import { encoderStatusName } from './feedbacks.js'
import { EncoderStatus } from './ingest-web.js'
import { driveLetter } from './options.js'

export const variableName = (name) => name.replace(/\W/g, '_')

/** @returns {{ definitions: Record<string, { name: string }>, values: Record<string, any> }} */
export function getVariables(ingests) {
	const definitions = {}
	const values = {}
	const add = (variableId, name, value) => {
		definitions[variableId] = { name }
		values[variableId] = value
	}
	const addStatistics = (id, name, statistics) => {
		if (!statistics) return
		add(`${id}-duration`, `Duration of ${name}`, statistics.durationText)
		add(`${id}-timecode`, `Timecode of ${name}`, statistics.tcText)
		add(`${id}-buffer`, `Buffer of ${name}`, statistics.buffer)
		add(`${id}-dropped`, `Dropped count of ${name}`, statistics.dropped)
	}
	const addStatus = (id, name, { name: value, status, statistics }) => {
		add(`${id}-name`, `Name of ${name}`, value)
		add(`${id}-status`, `Status of ${name}`, encoderStatusName(status))
		add(`${id}-status-code`, `Status code of ${name}`, status)
		addStatistics(id, name, statistics)
	}

	for (const ingest of ingests) {
		const id = `ingest-${ingest.id}`
		const name = `ingest ${ingest.name}`
		add(`${id}-name`, `Name of ${name}`, ingest.name)
		add(`${id}-ipAddress`, `IP address of ${name}`, ingest.ipAddress)
		add(`${id}-port`, `Port number of ${name}`, ingest.port)
		add(`${id}-status`, `Status of ${name}`, ingest.status)
		add(`${id}-cpu`, `CPU usage of ${name} machine`, ingest.stats.cpu)
		add(`${id}-ram`, `RAM usage of ${name} machine`, ingest.stats.ram)
		for (const drive of ingest.stats.hddInfo) {
			const letter = driveLetter(drive)
			add(`${id}-hdd-${letter.toLowerCase()}`, `HDD usage of ${name} machine drive ${letter}`, drive.percentUsed)
		}

		for (const encoder of ingest.encoders) {
			const encoderId = `${variableName(encoder.name)}-${ingest.id}`
			const encoderName = `${ingest.name}/${encoder.name}`
			addStatus(`encoder-${encoderId}`, `encoder ${encoderName}`, encoder)
			for (const profile of encoder.profiles ?? []) {
				addStatus(`profile-${profile.id}-${encoderId}`, `profile ${encoderName}/${profile.name}`, profile)
			}
		}

		const count = (status) => ingest.encoders.filter((encoder) => encoder.status === status).length
		add(`${id}-alarm-count`, `Alarm count of ${name}`, ingest.agentAlarms?.length)
		add(`${id}-encoder-count`, `Encoder count of ${name}`, ingest.encoders.length)
		add(`${id}-running-encoder-count`, `Running encoder count of ${name}`, count(EncoderStatus.Running))
		add(`${id}-paused-encoder-count`, `Paused encoder count of ${name}`, count(EncoderStatus.Paused))
	}
	return { definitions, values }
}
