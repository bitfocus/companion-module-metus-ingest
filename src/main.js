import { InstanceBase, InstanceStatus } from '@companion-module/base'
import { getActions } from './actions.js'
import { getConfigFields } from './config.js'
import { getFeedbacks } from './feedbacks.js'
import { IngestWeb } from './ingest-web.js'
import { getPresets } from './presets.js'
import { UpgradeScripts } from './upgrades.js'
import { getVariables } from './variables.js'

export { UpgradeScripts }

const STATUSES = {
	connecting: InstanceStatus.Connecting,
	ok: InstanceStatus.Ok,
	offline: InstanceStatus.ConnectionFailure,
	denied: InstanceStatus.AuthenticationFailure,
}

const OFFLINE = {
	ingests: [],
	findIngest: () => undefined,
	findEncoder: () => undefined,
	setPreview: () => {},
	destroy: () => {},
	invoke: async () => {
		throw new Error('Not connected to IngestWeb')
	},
}

export default class MetusIngestInstance extends InstanceBase {
	device = OFFLINE
	#definitionsKey

	async init(config, _isFirstInit, secrets) {
		await this.configUpdated(config, secrets)
	}

	async configUpdated(config, secrets) {
		await this.destroy()
		if (!/^https?:\/\/./.test(config.webAPIUrl) || !URL.canParse(config.webAPIUrl)) {
			this.updateStatus(InstanceStatus.BadConfig, 'Enter the IngestWeb API URL, such as http://192.168.0.115:5000')
		} else if (!config.userName || !secrets?.password) {
			this.updateStatus(InstanceStatus.BadConfig, 'Enter the IngestWeb user name and password')
		} else {
			this.device = new IngestWeb(
				{ url: config.webAPIUrl, userName: config.userName, password: secrets.password },
				{
					onStatus: (status, message) => this.updateStatus(STATUSES[status], message),
					onChange: () => this.#update(),
					onImage: () => this.checkFeedbacks('encoder-preview'),
					onLog: (level, message) => this.log(level, message),
				},
			)
		}
		this.#update()
	}

	async destroy() {
		this.device.destroy()
		this.device = OFFLINE
	}

	getConfigFields() {
		return getConfigFields()
	}

	#update() {
		const { definitions, values } = getVariables(this.device.ingests)

		// Values arrive all the time, but the Ingests and encoders rarely change
		const key = JSON.stringify([this.label, definitions])
		if (key !== this.#definitionsKey) {
			this.#definitionsKey = key
			this.setVariableDefinitions(definitions)
			this.setActionDefinitions(getActions(this))
			this.setFeedbackDefinitions(getFeedbacks(this))
			const { structure, presets } = getPresets(this)
			this.setPresetDefinitions(structure, presets)
		}
		this.setVariableValues(values)
		this.checkAllFeedbacks()
	}
}
