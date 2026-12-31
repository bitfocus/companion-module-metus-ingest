import { splitRgb } from '@companion-module/base'
import { Jimp } from 'jimp'

const DEFAULT_SIZE = { width: 72, height: 72 }
const BAR_HEIGHT = 18

function fillPixels(data, start, count, color) {
	const { r, g, b } = splitRgb(color)
	for (let i = start; i < start + count; i++) data.set([r, g, b, 255], i * 4)
}

const result = (data) => ({ imageBuffer: data.toString('base64'), imageBufferEncoding: { pixelFormat: 'RGBA' } })

/** @param values percentages, oldest first; stretched over the width of the button */
export function drawGraph(values, { width, height } = DEFAULT_SIZE, color) {
	const data = Buffer.alloc(width * height * 4)
	for (let x = 0; x < width; x++) {
		const position = (x / (width - 1)) * (values.length - 1)
		const before = values[Math.floor(position)]
		const value = before + (values[Math.ceil(position)] - before) * (position % 1)
		const top = height - Math.round((Math.min(Math.max(value, 0), 100) / 100) * (height - 1))
		for (let y = top; y < height; y++) fillPixels(data, y * width + x, 1, color)
	}
	return result(data)
}

export async function drawPreview(base64, { width, height } = DEFAULT_SIZE, barColor) {
	const image = await Jimp.read(Buffer.from(base64, 'base64'))
	image.resize({ w: width, h: height })
	const data = Buffer.from(image.bitmap.data)
	if (barColor !== undefined) fillPixels(data, (height - BAR_HEIGHT) * width, BAR_HEIGHT * width, barColor)
	return result(data)
}
