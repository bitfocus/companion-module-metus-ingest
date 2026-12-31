import { createServer } from 'node:http'
import { WebSocketServer } from 'ws'

const SEPARATOR = '\x1e'

/** Stands in for IngestWeb: login, Ingest list and the SignalR hub */
export async function startServer({ ingests = [], password = 'secret' } = {}) {
	const server = {
		invocations: [],
		sockets: new Set(),
		results: {},
		errors: {},
		send: (message) => server.sockets.forEach((socket) => socket.send(JSON.stringify(message) + SEPARATOR)),
		emit: (target, ...args) => server.send({ type: 1, target, arguments: args }),
		close: async () => {
			server.sockets.forEach((socket) => socket.terminate())
			http.closeAllConnections()
			await new Promise((resolve) => http.close(resolve))
		},
	}
	const authorized = ({ headers }) => headers.authorization === 'Bearer token-1'

	const http = createServer(async (request, response) => {
		let body = ''
		for await (const chunk of request) body += chunk
		const reply = (status, value) => {
			response.writeHead(status, { 'Content-Type': 'application/json' })
			response.end(JSON.stringify(value))
		}
		const { pathname } = new URL(request.url, 'http://localhost')
		if (pathname === '/users/login') {
			return JSON.parse(body).password === password ? reply(200, { token: { token: 'token-1' } }) : reply(400, {})
		}
		if (!authorized(request)) return reply(401, {})
		if (pathname === '/ingests') return reply(200, ingests)
		if (pathname === '/ingest/negotiate') {
			return reply(200, {
				negotiateVersion: 1,
				connectionId: 'public',
				connectionToken: 'private',
				availableTransports: [{ transport: 'WebSockets', transferFormats: ['Text', 'Binary'] }],
			})
		}
		reply(404, {})
	})
	new WebSocketServer({ server: http }).on('connection', (socket, request) => {
		if (new URL(request.url, 'http://localhost').searchParams.get('id') !== 'private') return socket.close()
		let ready = false
		socket.on('message', (data) => {
			for (const text of String(data).split(SEPARATOR).filter(Boolean)) {
				const message = JSON.parse(text)
				if (!ready) {
					ready = true
					server.sockets.add(socket)
					socket.on('close', () => server.sockets.delete(socket))
					socket.send(`{}${SEPARATOR}`)
				} else if (message.type === 1) {
					const { target, arguments: args, invocationId } = message
					server.invocations.push([target, ...args])
					const error = server.errors[target]
					const result = server.results[target]?.(...args) ?? null
					socket.send(JSON.stringify({ type: 3, invocationId, ...(error ? { error } : { result }) }) + SEPARATOR)
				}
			}
		})
	})
	await new Promise((resolve) => http.listen(0, '127.0.0.1', resolve))
	server.url = `http://127.0.0.1:${http.address().port}`
	return server
}

export const INGESTS = [
	{ id: 7, name: 'Studio A', ipAddress: '10.0.0.5', port: 32106 },
	{ id: 8, name: 'Studio B', ipAddress: '10.0.0.6', port: 32106 },
]

export const encoders = (...statuses) =>
	statuses.map((status, index) => ({
		id: `e${index + 1}`,
		name: `Encoder ${index + 1}`,
		status,
		statistics: { durationText: '00:01', tcText: '10:00:00:00', buffer: 5, dropped: 0 },
		profiles: [{ id: 1, name: 'Main', status, statistics: { buffer: 3 } }],
	}))

export async function until(check) {
	const deadline = Date.now() + 5000
	while (!check()) {
		if (Date.now() > deadline) throw new Error(`Timed out waiting for ${check}`)
		await new Promise((resolve) => setTimeout(resolve, 5))
	}
}
