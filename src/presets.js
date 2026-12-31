import { ALERT_STYLE, Black, White } from './colors.js'
import { DEFAULT_STATUS_COLORS } from './feedbacks.js'
import { driveLetter } from './options.js'
import { variableName } from './variables.js'

const COMMANDS = ['Start', 'Stop', 'Pause', 'Split']

export function getPresets(self) {
	const presets = {}
	const preset = (id, name, text, { action, feedbacks = [], style }) => {
		presets[id] = {
			type: 'simple',
			name,
			style: { text, size: 'auto', color: White, bgcolor: Black, ...style },
			steps: [{ down: action ? [{ actionId: action[0], options: action[1] ?? {} }] : [], up: [] }],
			feedbacks: feedbacks.map(([feedbackId, options, feedbackStyle]) => ({
				feedbackId,
				options,
				...(feedbackStyle && { style: feedbackStyle }),
			})),
		}
		return id
	}
	const variable = (id) => `$(${self.label}:${id})`

	const ingestPresets = (ingest) => {
		const ingestId = String(ingest.id)
		const value = (id) => variable(`ingest-${ingestId}-${id}`)
		const usage = (type) => [`${type}-usage`, { ingestId, limit: 90 }, ALERT_STYLE]
		const graphStyle = { size: '14', alignment: 'center:top' }
		return [
			...COMMANDS.map((command) =>
				preset(
					`${command.toLowerCase()}AllEncoders-${ingestId}`,
					`${command} All Encoders of ${ingest.name}`,
					`${value('name')}\n${command}\nAll`,
					{ action: [`${command.toLowerCase()}_all_encoders`, { ingestId }] },
				),
			),
			...['cpu', 'ram'].map((type) => {
				const name = type.toUpperCase()
				return preset(
					`${type}Usage-${ingestId}`,
					`${name} usage of ${ingest.name}`,
					`${value('name')}\n${name}\n${value(type)}%`,
					{ feedbacks: [usage(type)] },
				)
			}),
			...ingest.stats.hddInfo.map((drive) => {
				const letter = driveLetter(drive)
				const id = letter.toLowerCase()
				return preset(
					`hddUsage-${ingestId}-${id}`,
					`HDD ${letter} usage of ${ingest.name}`,
					`${value('name')}\nHDD ${letter}\n${value(`hdd-${id}`)}%`,
					{ feedbacks: [['hdd-usage', { drive: `${ingestId}/${id}`, limit: 90 }, ALERT_STYLE]] },
				)
			}),
			...['cpu', 'ram'].map((type) => {
				const name = type.toUpperCase()
				return preset(`${type}Graph-${ingestId}`, `${name} graph of ${ingest.name}`, `${name}: ${value(type)}%`, {
					feedbacks: [usage(type), [`${type}-graph`, { ingestId, fillColor: White }]],
					style: graphStyle,
				})
			}),
			preset(
				`alarm-count-${ingestId}`,
				`Alarm count of ${ingest.name}`,
				`${value('name')}\nAlarms\n${value('alarm-count')}`,
				{ feedbacks: [['alarm-count', { ingestId, limit: 1 }, ALERT_STYLE]] },
			),
		]
	}

	const encoderPresets = (ingest, encoder) => {
		const id = `${ingest.id}/${encoder.name}`
		const suffix = `encoder-${ingest.id}-${variableName(encoder.name)}`
		const value = (field) => variable(`encoder-${variableName(encoder.name)}-${ingest.id}-${field}`)
		const status = ['encoder-status', { id, ...DEFAULT_STATUS_COLORS }]
		const readout = (field, name, feedback) =>
			preset(`${field}-${suffix}`, `${name} of ${encoder.name}`, `${value('name')}\n${name}\n${value(field)}`, {
				feedbacks: [feedback],
				style: { size: '14' },
			})
		return [
			...COMMANDS.map((command) =>
				preset(`${command.toLowerCase()}-${suffix}`, `${command} ${encoder.name}`, `${command}\n${value('name')}`, {
					action: [`${command.toLowerCase()}_encoder`, { id }],
					feedbacks: [status],
				}),
			),
			preset(`start-stop-${suffix}`, `Start/Stop ${encoder.name}`, `Start ${encoder.name}`, {
				action: ['start_stop_encoder', { id }],
				feedbacks: [
					status,
					[
						'encoder-start-stop-button-text',
						{ id, txtStarted: `Stop ${encoder.name}`, txtNotStarted: `Start ${encoder.name}` },
					],
				],
			}),
			readout('duration', 'Duration', status),
			readout('timecode', 'Timecode', status),
			readout('buffer', 'Buffer', ['buffer-value', { id, limit: 60 }, ALERT_STYLE]),
			readout('dropped', 'Dropped', ['dropped-count', { id, limit: 1 }, ALERT_STYLE]),
			preset(`preview-${suffix}`, `Preview ${encoder.name}`, value('duration'), {
				feedbacks: [['encoder-preview', { id, showBottomBar: true, ...DEFAULT_STATUS_COLORS }]],
				style: { size: '14', show_topbar: false, alignment: 'center:bottom' },
			}),
			preset(`profiles-buffer-${suffix}`, `Buffer of ${encoder.name} profiles`, '', {
				feedbacks: [['encoder-profiles-buffer-values', { id }]],
				style: { size: '14' },
			}),
		]
	}

	const structure = [
		{
			id: 'global',
			name: 'All Ingests',
			definitions: ['', '_sync'].flatMap((suffix) =>
				COMMANDS.map((command) => {
					const label = suffix ? `Sync ${command}` : command
					const actionId = `${command.toLowerCase()}_all_ingests${suffix}`
					return preset(actionId, `${label} All Ingests`, `${label}\nAll\nIngests`, { action: [actionId] })
				}),
			),
		},
	]
	for (const ingest of self.device.ingests) {
		structure.push({ id: `ingest-${ingest.id}`, name: ingest.name, definitions: ingestPresets(ingest) })
		if (!ingest.encoders.length) continue
		structure.push({
			id: `encoders-${ingest.id}`,
			name: `${ingest.name} encoders`,
			definitions: ingest.encoders.map((encoder) => ({
				id: `encoder-${ingest.id}-${variableName(encoder.name)}`,
				type: 'simple',
				name: encoder.name,
				presets: encoderPresets(ingest, encoder),
			})),
		})
	}
	return { structure, presets }
}
