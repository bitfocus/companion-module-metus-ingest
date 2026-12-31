export function getConfigFields() {
	return [
		{
			type: 'textinput',
			id: 'webAPIUrl',
			label: 'IngestWeb API URL',
			description: 'Metus IngestWeb must be installed. The default port of its API is 5000.',
			tooltip: 'For example http://192.168.0.115:5000',
			width: 12,
			default: '',
			minLength: 1,
		},
		{
			type: 'textinput',
			id: 'userName',
			label: 'IngestWeb user name',
			description: 'A user with the Operator role',
			width: 6,
			default: '',
			minLength: 1,
		},
		{
			type: 'secret-text',
			id: 'password',
			label: 'IngestWeb password',
			width: 6,
		},
	]
}
