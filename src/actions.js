import { EncoderStatus } from './ingest-web.js'
import { encoderOption, ingestOption } from './options.js'

const COMMANDS = ['Start', 'Stop', 'Pause', 'Split']

export function getActions(self) {
	const { ingests } = self.device
	const actions = {}

	const withIngest = (ref, run) => {
		const ingest = self.device.findIngest(ref)
		if (!ingest?.controllerId) throw new Error(`Ingest "${ref}" is not connected`)
		return run(ingest.controllerId)
	}
	const withEncoder = (ref, run) => {
		const match = self.device.findEncoder(ref)
		if (!match?.ingest.controllerId) throw new Error(`Encoder "${ref}" not found`)
		return run(match.ingest.controllerId, match.encoder)
	}

	for (const command of COMMANDS) {
		const id = command.toLowerCase()
		actions[`${id}_all_ingests`] = {
			name: `${command} All Ingests`,
			options: [],
			callback: async () => {
				await self.device.invoke(`${command}AllIngests`)
			},
		}
		actions[`${id}_all_ingests_sync`] = {
			name: `Sync ${command} All Ingests`,
			options: [],
			callback: async () => {
				await self.device.invoke(`${command}AllIngestsSync`)
			},
		}
		actions[`${id}_all_encoders`] = {
			name: `${command} All Encoders`,
			options: [ingestOption(ingests)],
			callback: async ({ options }) => {
				await withIngest(options.ingestId, (controllerId) => self.device.invoke(`${command}AllEncoders`, controllerId))
			},
		}
		actions[`${id}_encoder`] = {
			name: `${command} Encoder`,
			options: [encoderOption(ingests)],
			callback: async ({ options }) => {
				await withEncoder(options.id, (controllerId, encoder) =>
					self.device.invoke(`${command}Encoder`, controllerId, encoder.id),
				)
			},
		}
	}

	actions.start_stop_encoder = {
		name: 'Start/Stop Encoder',
		options: [encoderOption(ingests)],
		callback: async ({ options }) => {
			await withEncoder(options.id, (controllerId, encoder) =>
				self.device.invoke(
					encoder.status === EncoderStatus.Stopped ? 'StartEncoder' : 'StopEncoder',
					controllerId,
					encoder.id,
				),
			)
		},
	}

	actions.load_project = {
		name: 'Load Project',
		options: [
			ingestOption(ingests),
			{
				type: 'textinput',
				id: 'path',
				label: 'Path to project',
				description: 'As seen by the Ingest computer',
				default: '',
				useVariables: true,
				minLength: 1,
			},
			{ type: 'checkbox', id: 'save', label: 'Save the current project first', default: false },
		],
		callback: async ({ options }) => {
			await withIngest(options.ingestId, (controllerId) =>
				self.device.invoke('LoadIngestProject', controllerId, options.path, options.save),
			)
		},
	}

	return actions
}
