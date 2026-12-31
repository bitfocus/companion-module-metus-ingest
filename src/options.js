const dropdown = (id, label, choices) => ({
	type: 'dropdown',
	id,
	label,
	default: choices[0]?.id ?? '',
	choices,
	// Keeps the choice of a button while its Ingest is offline
	allowCustom: true,
})

export const driveLetter = ({ name }) => name.slice(0, 1).toUpperCase()

export const ingestOption = (ingests) =>
	dropdown(
		'ingestId',
		'Ingest',
		ingests.map(({ id, name }) => ({ id: String(id), label: name })),
	)

export const encoderOption = (ingests) =>
	dropdown(
		'id',
		'Encoder',
		ingests.flatMap(({ id, name, encoders }) =>
			encoders.map((encoder) => ({ id: `${id}/${encoder.name}`, label: `${name}/${encoder.name}` })),
		),
	)

export const driveOption = (ingests) =>
	dropdown(
		'drive',
		'Drive',
		ingests.flatMap(({ id, name, stats }) =>
			stats.hddInfo.map((drive) => ({
				id: `${id}/${driveLetter(drive).toLowerCase()}`,
				label: `${name}/${driveLetter(drive)}`,
			})),
		),
	)
