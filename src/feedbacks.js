import { ALERT_STYLE, Black, Orange, Red, White } from './colors.js'
import { drawGraph, drawPreview } from './images.js'
import { EncoderStatus } from './ingest-web.js'
import { driveLetter, driveOption, encoderOption, ingestOption } from './options.js'

const color = (id, label, value) => ({ type: 'colorpicker', id, label, default: value })

const STATUS_COLORS = [
	color('fgStopped', 'Stopped foreground color', White),
	color('bgStopped', 'Stopped background color', Black),
	color('fgRunning', 'Running foreground color', White),
	color('bgRunning', 'Running background color', Red),
	color('fgPaused', 'Paused foreground color', White),
	color('bgPaused', 'Paused background color', Orange),
]

export const DEFAULT_STATUS_COLORS = Object.fromEntries(STATUS_COLORS.map((field) => [field.id, field.default]))

function statusColors(status, options) {
	const name = Object.keys(EncoderStatus).find((key) => EncoderStatus[key] === status)
	return name ? { color: options[`fg${name}`], bgcolor: options[`bg${name}`] } : {}
}

export function getFeedbacks(self) {
	const { ingests } = self.device
	const findEncoder = ({ id }) => self.device.findEncoder(id)?.encoder

	const limit = (label, value, max) => ({
		type: 'number',
		id: 'limit',
		label,
		default: value,
		min: 0,
		max,
		...(max === 100 && { range: true }),
	})
	const atLeast = (name, description, options, getValue) => ({
		type: 'boolean',
		name,
		description,
		defaultStyle: ALERT_STYLE,
		options,
		callback: ({ options }) => (getValue(options) ?? -1) >= options.limit,
	})
	const graph = (name, field) => ({
		type: 'advanced',
		name,
		description: `${name} of the Ingest machine.`,
		affectedProperties: ['imageBuffer'],
		options: [ingestOption(ingests), color('fillColor', 'Fill color', White)],
		callback: ({ options, image }) => {
			const values = self.device.findIngest(options.ingestId)?.stats[field]
			return values?.length ? drawGraph(values, image, options.fillColor) : {}
		},
	})

	return {
		'encoder-state': {
			type: 'boolean',
			name: 'Encoder Is Running, Paused or Stopped',
			description: 'Change the style of the button while the encoder is in this state.',
			defaultStyle: ALERT_STYLE,
			options: [
				encoderOption(ingests),
				{
					type: 'dropdown',
					id: 'state',
					label: 'State',
					default: 'running',
					choices: [
						{ id: 'running', label: 'Running' },
						{ id: 'paused', label: 'Paused' },
						{ id: 'stopped', label: 'Stopped' },
					],
				},
			],
			callback: ({ options }) => encoderStatusName(findEncoder(options)?.status) === options.state,
		},
		'cpu-usage': atLeast(
			'CPU Usage',
			'If CPU usage is high, change the style of the button.',
			[ingestOption(ingests), limit('Usage limit', 90, 100)],
			({ ingestId }) => self.device.findIngest(ingestId)?.stats.cpu,
		),
		'ram-usage': atLeast(
			'RAM Usage',
			'If RAM usage is high, change the style of the button.',
			[ingestOption(ingests), limit('Usage limit', 90, 100)],
			({ ingestId }) => self.device.findIngest(ingestId)?.stats.ram,
		),
		'hdd-usage': atLeast(
			'HDD Usage',
			'If HDD usage is high, change the style of the button.',
			[driveOption(ingests), limit('Usage limit', 90, 100)],
			({ drive }) => {
				const [ingestId, letter] = drive.split('/')
				const ingest = self.device.findIngest(ingestId)
				return ingest?.stats.hddInfo.find((info) => driveLetter(info).toLowerCase() === letter)?.percentUsed
			},
		),
		'alarm-count': atLeast(
			'Alarm Count',
			'Change the style of the button if the alarm count reaches the limit.',
			[ingestOption(ingests), limit('Limit', 1, 1000)],
			({ ingestId }) => self.device.findIngest(ingestId)?.agentAlarms?.length,
		),
		'buffer-value': atLeast(
			'Buffer Value',
			'If the buffer value is high, change the style of the button.',
			[encoderOption(ingests), limit('Limit', 60, 1000000)],
			(options) => findEncoder(options)?.statistics?.buffer,
		),
		'dropped-count': atLeast(
			'Dropped Count',
			'If the dropped count is high, change the style of the button.',
			[encoderOption(ingests), limit('Limit', 1, 1000000)],
			(options) => findEncoder(options)?.statistics?.dropped,
		),
		'encoder-status': {
			type: 'advanced',
			name: 'Encoder Status',
			description: 'Change the style of the button according to the encoder status.',
			affectedProperties: ['color', 'bgcolor'],
			options: [encoderOption(ingests), ...STATUS_COLORS],
			callback: ({ options }) => statusColors(findEncoder(options)?.status, options),
		},
		'encoder-start-stop-button-text': {
			type: 'advanced',
			name: 'Encoder Start/Stop',
			description: 'Change the text of the button according to the encoder status.',
			affectedProperties: ['text'],
			options: [
				encoderOption(ingests),
				{ type: 'textinput', id: 'txtStarted', label: 'Started button text', default: 'Stop' },
				{ type: 'textinput', id: 'txtNotStarted', label: 'Not started button text', default: 'Start' },
			],
			callback: ({ options }) => {
				const status = findEncoder(options)?.status
				if (!status) return {}
				return { text: status === EncoderStatus.Stopped ? options.txtNotStarted : options.txtStarted }
			},
		},
		'encoder-preview': {
			type: 'advanced',
			name: 'Encoder Preview',
			description: 'Shows the encoder preview.',
			affectedProperties: ['imageBuffer', 'color'],
			options: [
				encoderOption(ingests),
				{ type: 'checkbox', id: 'showBottomBar', label: 'Show bottom bar', default: true },
				...STATUS_COLORS,
			],
			callback: async ({ id, options, image }) => {
				self.device.setPreview(id, options.id)
				const { ingest, encoder } = self.device.findEncoder(options.id) ?? {}
				const data = ingest?.encoderImages[encoder.id]
				if (!data) return {}
				const { color = White, bgcolor = Black } = statusColors(encoder.status, options)
				return { ...(await drawPreview(data, image, options.showBottomBar ? bgcolor : undefined)), color }
			},
			unsubscribe: ({ id }) => self.device?.setPreview(id, undefined),
		},
		'cpu-graph': graph('CPU Graph', 'cpuGraph'),
		'ram-graph': graph('RAM Graph', 'ramGraph'),
		'encoder-profiles-buffer-values': {
			type: 'advanced',
			name: 'Encoder Profiles Buffer Values',
			description: 'Shows the buffer values of the encoder and its profiles.',
			affectedProperties: ['text'],
			options: [encoderOption(ingests)],
			callback: ({ options }) => {
				const encoder = findEncoder(options)
				if (!encoder?.statistics || !encoder.profiles) return {}
				const values = [encoder, ...encoder.profiles].flatMap(({ statistics }) => statistics?.buffer ?? [])
				return { text: `${encoder.name}\n${values.join('-')}` }
			},
		},
	}
}

export function encoderStatusName(status) {
	return { 1: 'stopped', 2: 'running', 3: 'paused' }[status] ?? 'na'
}
