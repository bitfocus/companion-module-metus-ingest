const text = (value) => ({ isExpression: false, value })

// Companion counts how many of these have run, so only ever append to this list
export const UpgradeScripts = [
	// 2.0.0: from the telnet interface of one Ingest to IngestWeb, which can control several.
	// Buttons keep the address of their Ingest, as its IngestWeb id isn't known here.
	({ currentConfig }, { config, actions, feedbacks }) => {
		const host = (config ?? currentConfig)?.host ?? ''
		const encoder = (option) => text(`${host && `${host}/`}Encoder ${option?.value ?? 1}`)
		const changes = {
			start: ({ encoderID }) => ['start_encoder', { id: encoder(encoderID) }],
			stop: ({ encoderID }) => ['stop_encoder', { id: encoder(encoderID) }],
			start_all: () => ['start_all_encoders', { ingestId: text(host) }],
			stop_all: () => ['stop_all_encoders', { ingestId: text(host) }],
			split: () => ['split_all_encoders', { ingestId: text(host) }],
			load: ({ path }) => ['load_project', { ingestId: text(host), path: path ?? text(''), save: text(false) }],
		}

		const updatedActions = actions.filter((action) => Object.hasOwn(changes, action.actionId))
		for (const action of updatedActions) {
			;[action.actionId, action.options] = changes[action.actionId](action.options)
		}

		const updatedFeedbacks = feedbacks.filter(({ feedbackId }) => feedbackId === 'encoder_started')
		for (const feedback of updatedFeedbacks) {
			const { encoder: number, fg, bg } = feedback.options
			feedback.feedbackId = 'encoder-state'
			feedback.options = { id: encoder(number), state: text('running') }
			feedback.style = { color: fg?.value ?? 0xffffff, bgcolor: bg?.value ?? 0xff0000 }
		}

		const updatedConfig =
			config?.host && !config.webAPIUrl ? { ...config, webAPIUrl: `http://${config.host}:5000`, userName: '' } : null
		return { updatedConfig, updatedActions, updatedFeedbacks }
	},
]
