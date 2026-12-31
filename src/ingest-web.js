import { isIP } from 'node:net'
import { setTimeout as delay } from 'node:timers/promises'
import { Hub } from './hub.js'

const RETRY_DELAY = 5000

export const EncoderStatus = { Stopped: 1, Running: 2, Paused: 3 }

/** Connection to an IngestWeb server, and the state of the Ingests it controls */
export class IngestWeb {
	#config
	#events
	#hub
	#abort = new AbortController()
	/** Wanted previews: feedback id → encoder reference */
	#previews = new Map()
	/** Joined previews: key → [controllerId, encoderId] */
	#joined = new Map()

	ingests = []

	/**
	 * @param {{ url: string, userName: string, password: string }} config
	 * @param {{
	 *   onStatus: (status: 'connecting' | 'ok' | 'offline' | 'denied', message?: string) => void,
	 *   onChange: () => void,
	 *   onImage: () => void,
	 *   onLog: (level: string, message: string) => void,
	 * }} events
	 */
	constructor(config, events) {
		this.#config = { ...config, url: config.url.trim().replace(/\/+$/, '') }
		this.#events = events
		void this.#run(this.#abort.signal)
	}

	destroy() {
		this.#abort.abort()
	}

	async #run(signal) {
		while (!signal.aborted) {
			this.#events.onStatus('connecting')
			try {
				await this.#connect(signal)
				this.#events.onStatus('ok')
				await this.#hub.closed
				if (!signal.aborted) this.#events.onStatus('offline', 'Connection to IngestWeb lost')
			} catch (error) {
				if (signal.aborted) return
				if (error.denied) {
					this.#events.onStatus('denied', 'IngestWeb refused the user name or password')
					return
				}
				const reason = error.cause?.message || error.message
				this.#events.onLog('debug', `Cannot connect to IngestWeb: ${reason}`)
				this.#events.onStatus('offline', `Cannot connect to IngestWeb: ${reason}`)
			}
			if (signal.aborted) return
			this.#hub = undefined
			this.#joined.clear()
			this.ingests.forEach(setDisconnected)
			this.#events.onChange()
			await delay(RETRY_DELAY, undefined, { signal }).catch(() => {})
		}
	}

	async #connect(signal) {
		const login = await this.#request('/users/login', signal, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ userName: this.#config.userName, password: this.#config.password }),
		})
		if (login.status === 400 || login.status === 401) throw Object.assign(new Error('Login refused'), { denied: true })
		const token = (await readJson(login)).token.token

		const hub = await Hub.connect(`${this.#config.url}/ingest`, token, this.#handlers(), signal)
		this.#hub = hub
		try {
			const list = await readJson(
				await this.#request('/ingests', signal, { headers: { Authorization: `Bearer ${token}` } }),
			)
			this.ingests = list.map((ingest) => newIngest(ingest, this.ingests.find(({ id }) => id === ingest.id)?.encoders))
		} catch (error) {
			hub.close()
			throw error
		}
		this.#events.onChange()
		for (const ingest of this.ingests) this.#connectIngest(ingest.id)
	}

	#request(path, signal, init) {
		return fetch(this.#config.url + path, {
			...init,
			signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
		})
	}

	#connectIngest(id) {
		this.invoke('ConnectToIngest', id).then(
			(result) => {
				const ingest = this.ingests.find((x) => x.id === id)
				if (!ingest || !result?.controllerId) return
				ingest.controllerId = result.controllerId
				this.#changed()
			},
			(error) => this.#events.onLog('warn', `Cannot connect to Ingest ${this.findIngest(id)?.name}: ${error.message}`),
		)
	}

	#changed() {
		this.#syncPreviews()
		this.#events.onChange()
	}

	#handlers() {
		const update = (match, change) => (payload) => {
			const ingests = this.ingests.filter((ingest) => match(ingest, payload))
			ingests.forEach((ingest) => change(ingest, payload))
			if (ingests.length) this.#changed()
		}
		const byController = (ingest, { controllerId }) => ingest.controllerId === controllerId
		const byAddress = (ingest, { ipAddress, port }) => ingest.ipAddress === ipAddress && ingest.port === port
		const setStatus = (status) =>
			update(byAddress, (ingest, { controllerId }) => {
				if (status === 'disconnected') setDisconnected(ingest)
				ingest.status = status
				ingest.controllerId = controllerId
			})
		const connected = setStatus('connected')
		const setAlarms = update(byController, (ingest, { alarms }) => (ingest.agentAlarms = alarms))
		const readAlarms = ({ controllerId }) =>
			this.invoke('GetAgentAlarms', controllerId).then(
				(alarms) => setAlarms({ controllerId, alarms }),
				(error) => this.#events.onLog('debug', `Cannot read alarms: ${error.message}`),
			)

		return {
			ConnectionMade: (payload) => {
				connected(payload)
				void readAlarms(payload)
				this.invoke('JoinToIngestGroup', payload.controllerId).catch((error) =>
					this.#events.onLog('warn', `Cannot follow Ingest: ${error.message}`),
				)
			},
			Connecting: setStatus('connecting'),
			ConnectionClosed: setStatus('disconnected'),
			ConnectionError: setStatus('disconnected'),
			AppSystemInfoUpdated: update(byController, (ingest, { cpu, ram, cpuGraph, ramGraph, hddInfo }) => {
				ingest.stats = { cpu, ram, cpuGraph, ramGraph, hddInfo: hddInfo?.length ? hddInfo : ingest.stats.hddInfo }
			}),
			StatisticsUpdated: update(byController, (ingest, { encoders }) => (ingest.encoders = encoders ?? [])),
			EncoderUpdated: update(byController, (ingest, { encoderId, encoderName }) => {
				const encoder = ingest.encoders.find(({ id }) => id === encoderId)
				if (encoder) encoder.name = encoderName
			}),
			EncoderRemoved: update(byController, (ingest, { encoderId }) => {
				ingest.encoders = ingest.encoders.filter(({ id }) => id !== encoderId)
			}),
			EncoderFrameImageReceived: ({ controllerId, encoderId, base64ImageData }) => {
				const ingest = this.ingests.find((x) => x.controllerId === controllerId)
				if (!ingest) return
				ingest.encoderImages[encoderId] = base64ImageData
				this.#events.onImage()
			},
			AgentAlarmsUpdated: readAlarms,
			IngestAdded: (ingest) => {
				if (this.ingests.some(({ id }) => id === ingest.id)) return
				this.ingests.push(newIngest(ingest))
				this.#changed()
				this.#connectIngest(ingest.id)
			},
			IngestUpdated: update(
				(ingest, { id }) => ingest.id === id,
				(ingest, payload) => Object.assign(ingest, payload),
			),
			IngestRemoved: (id) => {
				this.ingests = this.ingests.filter((ingest) => ingest.id !== id)
				this.#changed()
			},
		}
	}

	invoke(target, ...args) {
		return this.#hub ? this.#hub.invoke(target, ...args) : Promise.reject(new Error('Not connected to IngestWeb'))
	}

	/**
	 * Buttons made for version 1 know the address of the Ingest rather than its id,
	 * or nothing at all, which is enough when there is only one.
	 */
	findIngest(ref) {
		ref = String(ref ?? '')
		return (
			this.ingests.find(({ id }) => String(id) === ref) ??
			this.ingests.find(({ ipAddress }) => ref && ipAddress === ref) ??
			(this.ingests.length === 1 && (!ref || isIP(ref)) ? this.ingests[0] : undefined)
		)
	}

	/** @param ref `<ingest>/<encoder name>`, as encoder ids can change between sessions, or only the name if it is unique */
	findEncoder(ref) {
		ref = String(ref ?? '')
		const slash = ref.indexOf('/')
		const ingestRef = ref.slice(0, Math.max(slash, 0))
		const name = ref.slice(slash + 1)
		const ingest = ingestRef && this.findIngest(ingestRef)
		const ingests = ingest ? [ingest] : !ingestRef || isIP(ingestRef) ? this.ingests : []
		const matches = ingests.flatMap((ingest) =>
			ingest.encoders.filter((encoder) => encoder.name === name).map((encoder) => ({ ingest, encoder })),
		)
		return ingest || matches.length === 1 ? matches[0] : undefined
	}

	/** Preview images are only sent for encoders that were asked for */
	setPreview(feedbackId, encoderRef) {
		if (this.#previews.get(feedbackId) === encoderRef) return
		if (encoderRef) this.#previews.set(feedbackId, encoderRef)
		else this.#previews.delete(feedbackId)
		this.#syncPreviews()
	}

	#syncPreviews() {
		const wanted = new Map()
		for (const ref of this.#previews.values()) {
			const { ingest, encoder } = this.findEncoder(ref) ?? {}
			if (ingest?.controllerId) wanted.set(`${ingest.controllerId}/${encoder.id}`, [ingest.controllerId, encoder.id])
		}
		const change = (target, args) =>
			this.invoke(target, ...args).catch((error) => this.#events.onLog('debug', `${target}: ${error.message}`))
		if (!this.#hub) return
		for (const [key, args] of this.#joined) if (!wanted.has(key)) void change('LeaveFromEncoderImageGroup', args)
		for (const [key, args] of wanted) if (!this.#joined.has(key)) void change('JoinToEncoderImageGroup', args)
		this.#joined = wanted
	}
}

function newIngest(ingest, encoders = []) {
	return {
		...ingest,
		status: 'disconnected',
		stats: { cpu: 0, ram: 0, hddInfo: [] },
		encoderImages: {},
		encoders,
		agentAlarms: null,
	}
}

function setDisconnected(ingest) {
	ingest.status = 'disconnected'
	ingest.encoders = ingest.encoders.map((encoder) => ({ ...encoder, status: undefined }))
	ingest.encoderImages = {}
}

async function readJson(response) {
	if (!response.ok) throw new Error(`HTTP ${response.status}`)
	return response.json()
}
