import assert from 'node:assert/strict'
import { test } from 'node:test'
import { IngestWeb } from '../src/ingest-web.js'
import { INGESTS, encoders, startServer, until } from './server.js'

async function setup(t, { ingests = INGESTS, password = 'secret' } = {}) {
	const server = await startServer({ ingests })
	server.results.ConnectToIngest = (id) => ({ controllerId: `c${id}` })
	server.results.GetAgentAlarms = () => [{}, {}]
	const statuses = []
	const device = new IngestWeb(
		{ url: `${server.url}/`, userName: 'operator', password },
		{ onStatus: (status) => statuses.push(status), onChange: () => {}, onImage: () => {}, onLog: () => {} },
	)
	t.after(async () => {
		device.destroy()
		await server.close()
	})
	return { server, device, statuses }
}

const connected = async ({ server, device }) => {
	await until(() => device.ingests.length && device.ingests.every(({ controllerId }) => controllerId))
	for (const { id, controllerId, ipAddress, port } of device.ingests) {
		server.emit('ConnectionMade', { ipAddress, port, controllerId })
		server.emit('StatisticsUpdated', { controllerId, encoders: encoders(1, id === 7 ? 2 : 1) })
	}
	await until(() => device.ingests.every((ingest) => ingest.encoders.length && ingest.agentAlarms))
}

test('logs in, connects to each Ingest and follows it', async (t) => {
	const context = await setup(t)
	await connected(context)
	const { server, device, statuses } = context
	assert.deepEqual(statuses, ['connecting', 'ok'])
	assert.deepEqual(
		device.ingests.map(({ status, agentAlarms }) => [status, agentAlarms.length]),
		[
			['connected', 2],
			['connected', 2],
		],
	)
	const targets = server.invocations.map((call) => call.join(' '))
	for (const id of [7, 8]) {
		assert.ok(targets.includes(`ConnectToIngest ${id}`))
		assert.ok(targets.includes(`JoinToIngestGroup c${id}`))
	}
})

test('a refused login is not repeated', async (t) => {
	const { statuses, device } = await setup(t, { password: 'wrong' })
	await until(() => statuses.at(-1) === 'denied')
	await assert.rejects(device.invoke('StartAllIngests'), /Not connected/)
})

test('server errors reach the caller', async (t) => {
	const context = await setup(t)
	await connected(context)
	context.server.errors.StartEncoder = 'Encoder is busy'
	await assert.rejects(context.device.invoke('StartEncoder', 'c7', 'e1'), /Encoder is busy/)
})

test('finds encoders by Ingest id, address or unique name', async (t) => {
	const context = await setup(t)
	await connected(context)
	const { device, server } = context
	const find = (ref) => {
		const match = device.findEncoder(ref)
		return match && [match.ingest.id, match.encoder.id]
	}
	assert.deepEqual(find('7/Encoder 2'), [7, 'e2'])
	assert.deepEqual(find('10.0.0.6/Encoder 2'), [8, 'e2'])
	assert.equal(find('Encoder 2'), undefined, 'both Ingests have this name')
	assert.equal(find('10.0.0.99/Encoder 2'), undefined)
	assert.equal(find('9/Encoder 2'), undefined)
	assert.equal(find(''), undefined)

	server.emit('EncoderUpdated', { controllerId: 'c8', encoderId: 'e2', encoderName: 'Cam/2' })
	await until(() => find('8/Cam/2'))
	assert.deepEqual(find('10.0.0.99/Encoder 2'), [7, 'e2'], 'now unique')
	assert.equal(find('9/Encoder 2'), undefined, 'a removed Ingest is never replaced by another')

	assert.equal(device.findIngest('10.0.0.99'), undefined)
	server.emit('IngestRemoved', 8)
	await until(() => device.ingests.length === 1)
	assert.equal(device.findIngest('10.0.0.99').id, 7)
	assert.equal(device.findIngest('').id, 7)
	assert.equal(device.findIngest('8'), undefined)
})

test('previews are shared between buttons and stop with the last one', async (t) => {
	const context = await setup(t)
	const { device, server } = context
	device.setPreview('a', '7/Encoder 1')
	await connected(context)
	device.setPreview('b', '7/Encoder 1')
	const calls = () => server.invocations.filter(([target]) => target.endsWith('EncoderImageGroup'))
	await until(() => calls().length)
	device.setPreview('a', undefined)
	await device.invoke('GetVersion')
	assert.deepEqual(calls(), [['JoinToEncoderImageGroup', 'c7', 'e1']])
	device.setPreview('b', undefined)
	await until(() => calls().length === 2)
	assert.deepEqual(calls()[1], ['LeaveFromEncoderImageGroup', 'c7', 'e1'])
})

test('forgets encoder states while disconnected, and reconnects', { timeout: 15000 }, async (t) => {
	const context = await setup(t)
	await connected(context)
	const { device, server, statuses } = context
	device.setPreview('a', '7/Encoder 1')
	await until(() => server.invocations.some(([target]) => target === 'JoinToEncoderImageGroup'))
	server.invocations.length = 0
	server.sockets.forEach((socket) => socket.terminate())
	await until(() => statuses.at(-1) === 'offline')
	assert.equal(device.findEncoder('7/Encoder 2').encoder.status, undefined)
	await new Promise((resolve) => setTimeout(resolve, 5000))
	await until(() => statuses.at(-1) === 'ok')
	await until(() => server.invocations.some(([target]) => target === 'JoinToEncoderImageGroup'))
})
