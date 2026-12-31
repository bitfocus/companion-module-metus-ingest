const SEPARATOR = '\x1e'
const PING_INTERVAL = 15000
const SERVER_TIMEOUT = 30000

const Type = { Invocation: 1, Completion: 3, Ping: 6, Close: 7 }

/**
 * Minimal ASP.NET Core SignalR client (JSON protocol over WebSocket).
 * The official @microsoft/signalr package loads its Node dependencies at run time, which fails once a module is packaged.
 */
export class Hub {
	#socket
	#handlers
	#pending = new Map()
	#nextId = 1
	#pingTimer
	#timeout
	#close

	/** Resolves when the connection has ended */
	closed = new Promise((resolve) => (this.#close = resolve))

	constructor(socket, handlers) {
		this.#socket = socket
		this.#handlers = handlers
	}

	/**
	 * @param {string} url
	 * @param {string} token
	 * @param {Record<string, (payload: any) => void>} handlers
	 * @param {AbortSignal} signal ends the connection
	 */
	static async connect(url, token, handlers, signal) {
		const headers = { Authorization: `Bearer ${token}` }
		const response = await fetch(`${url}/negotiate?negotiateVersion=1`, {
			method: 'POST',
			headers,
			signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
		})
		if (!response.ok) throw Object.assign(new Error(`HTTP ${response.status}`), { status: response.status })
		const { connectionToken, connectionId, error } = await response.json()
		if (error) throw new Error(error)

		const socketUrl = new URL(url)
		socketUrl.protocol = socketUrl.protocol === 'https:' ? 'wss:' : 'ws:'
		socketUrl.searchParams.set('id', connectionToken ?? connectionId)
		socketUrl.searchParams.set('access_token', token)
		const hub = new Hub(new WebSocket(socketUrl, { headers }), handlers)
		await hub.#start(signal)
		return hub
	}

	#start(signal) {
		return new Promise((resolve, reject) => {
			const end = () => {
				clearInterval(this.#pingTimer)
				clearTimeout(this.#timeout)
				signal.removeEventListener('abort', end)
				this.#socket.close()
				const error = new Error('Connection to IngestWeb closed')
				for (const pending of this.#pending.values()) pending.reject(error)
				this.#pending.clear()
				reject(error)
				this.#close()
			}
			const alive = () => {
				clearTimeout(this.#timeout)
				this.#timeout = setTimeout(end, SERVER_TIMEOUT)
			}

			let buffer = ''
			let ready = false
			this.#socket.addEventListener('open', () => this.#send({ protocol: 'json', version: 1 }))
			this.#socket.addEventListener('close', end)
			this.#socket.addEventListener('error', end)
			this.#socket.addEventListener('message', ({ data }) => {
				alive()
				const messages = (buffer + data).split(SEPARATOR)
				buffer = messages.pop()
				for (const text of messages) {
					const message = JSON.parse(text)
					if (ready) {
						this.#receive(message, end)
					} else if (message.error) {
						reject(new Error(message.error))
						end()
					} else {
						ready = true
						this.#pingTimer = setInterval(() => this.#send({ type: Type.Ping }), PING_INTERVAL)
						resolve()
					}
				}
			})
			alive()
			signal.addEventListener('abort', end)
			if (signal.aborted) end()
		})
	}

	#receive(message, end) {
		if (message.type === Type.Invocation) {
			this.#handlers[message.target]?.(...message.arguments)
		} else if (message.type === Type.Completion) {
			const pending = this.#pending.get(message.invocationId)
			this.#pending.delete(message.invocationId)
			if (message.error) pending?.reject(new Error(message.error))
			else pending?.resolve(message.result)
		} else if (message.type === Type.Close) {
			end()
		}
	}

	close() {
		this.#socket.close()
	}

	#send(message) {
		if (this.#socket.readyState === WebSocket.OPEN) this.#socket.send(JSON.stringify(message) + SEPARATOR)
	}

	invoke(target, ...args) {
		if (this.#socket.readyState !== WebSocket.OPEN) return Promise.reject(new Error('Not connected to IngestWeb'))
		const invocationId = String(this.#nextId++)
		return new Promise((resolve, reject) => {
			this.#pending.set(invocationId, { resolve, reject })
			this.#send({ type: Type.Invocation, invocationId, target, arguments: args })
		})
	}
}
