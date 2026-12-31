import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Jimp } from 'jimp'
import { getActions } from '../src/actions.js'
import { getFeedbacks } from '../src/feedbacks.js'
import { drawGraph, drawPreview } from '../src/images.js'
import { getPresets } from '../src/presets.js'
import { UpgradeScripts } from '../src/upgrades.js'
import { getVariables } from '../src/variables.js'
import { encoders } from './server.js'

const value = (value) => ({ isExpression: false, value })
const upgrade = (config, actions, feedbacks = []) =>
	UpgradeScripts[0]({ currentConfig: config }, { config, secrets: null, actions, feedbacks })

test('version 1 buttons are converted', () => {
	const config = { host: '10.0.0.5', port: '32106' }
	const { updatedConfig, updatedActions, updatedFeedbacks } = upgrade(
		config,
		[
			{ actionId: 'start', options: { encoderID: value(2) } },
			{ actionId: 'stop_all', options: {} },
			{ actionId: 'load', options: { path: value('C:\\a.prj') } },
		],
		[{ feedbackId: 'encoder_started', options: { encoder: value('1'), fg: value(1), bg: value(2) } }],
	)
	assert.equal(updatedConfig.webAPIUrl, 'http://10.0.0.5:5000')
	assert.deepEqual(updatedActions, [
		{ actionId: 'start_encoder', options: { id: value('10.0.0.5/Encoder 2') } },
		{ actionId: 'stop_all_encoders', options: { ingestId: value('10.0.0.5') } },
		{
			actionId: 'load_project',
			options: { ingestId: value('10.0.0.5'), path: value('C:\\a.prj'), save: value(false) },
		},
	])
	assert.deepEqual(updatedFeedbacks, [
		{
			feedbackId: 'encoder-state',
			options: { id: value('10.0.0.5/Encoder 1'), state: value('running') },
			style: { color: 1, bgcolor: 2 },
		},
	])
})

test('presets only refer to things that exist', () => {
	const ingest = {
		id: 7,
		name: 'Studio A',
		status: 'connected',
		stats: { cpu: 1, ram: 2, hddInfo: [{ name: 'C:\\', percentUsed: 3 }] },
		encoders: encoders(1, 2),
	}
	const self = { label: 'metus', device: { ingests: [ingest] } }
	const { structure, presets } = getPresets(self)
	const actions = getActions(self)
	const feedbacks = getFeedbacks(self)
	const { definitions } = getVariables([ingest])
	const checkOptions = (definition, options) =>
		assert.deepEqual(Object.keys(options).sort(), definition.options.map(({ id }) => id).sort())

	for (const { style, steps, feedbacks: used } of Object.values(presets)) {
		for (const { actionId, options } of steps[0].down) checkOptions(actions[actionId], options)
		for (const { feedbackId, options } of used) checkOptions(feedbacks[feedbackId], options)
		for (const [, id] of style.text.matchAll(/\$\(metus:([^)]+)\)/g)) assert.ok(definitions[id], id)
	}
	const listed = structure.flatMap(({ definitions }) => definitions.flatMap((item) => item.presets ?? item))
	assert.deepEqual(listed.sort(), Object.keys(presets).sort())
})

test('graphs are drawn from any number of readings', () => {
	const size = { width: 4, height: 4 }
	const column = (values, x) => {
		const data = Buffer.from(drawGraph(values, size, 0xff0000).imageBuffer, 'base64')
		return [0, 1, 2, 3].map((y) => data[(y * 4 + x) * 4])
	}
	assert.deepEqual(column([100], 3), [0, 255, 255, 255])
	assert.deepEqual(column([0, 100], 0), [0, 0, 0, 0])
	assert.deepEqual(column([0, 100], 3), [0, 255, 255, 255])
	assert.deepEqual(column(new Array(100).fill(0), 2), [0, 0, 0, 0])
})

test('previews are scaled, with a bar in the status color', async () => {
	const jpeg = await new Jimp({ width: 160, height: 90, color: 0x00ff00ff }).getBuffer('image/jpeg')
	const { imageBuffer } = await drawPreview(jpeg.toString('base64'), { width: 72, height: 72 }, 0xff0000)
	const data = Buffer.from(imageBuffer, 'base64')
	assert.equal(data.length, 72 * 72 * 4)
	assert.ok(data[1] > 240 && data[0] < 15, 'picture')
	assert.deepEqual([...data.subarray(-4)], [255, 0, 0, 255], 'bar')
})
