import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inflateSync } from 'node:zlib';
import { encodePng, renderFrame } from '../../tools/sprites/png.ts';
import { parseSprite } from '../../tools/sprites/spr.ts';

const tiny = 'sprite t\nsize 2x2\nanchor 0,1\nframe f\nk5k5\n..k3\n';
test('PNG has a valid header and pixel data', () => {
	const png = encodePng(2, 1, new Uint8Array([255, 0, 0, 255, 0, 0, 0, 0]));
	assert.deepEqual([...png.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
	const buf = Buffer.from(png.buffer, png.byteOffset, png.byteLength);
	assert.deepEqual([buf.readUInt32BE(16), buf.readUInt32BE(20)], [2, 1]);
	const idatAt = buf.indexOf('IDAT');
	const len = buf.readUInt32BE(idatAt - 4);
	const raw = inflateSync(buf.subarray(idatAt + 4, idatAt + 4 + len));
	assert.deepEqual([...raw], [0, 255, 0, 0, 255, 0, 0, 0, 0]);
});
test('renderFrame scales by whole pixels and keeps clear pixels clear', () => {
	const colours = new Map([
		['k5', '#f4f0e3'],
		['k3', '#839085'],
	]);
	const frame = parseSprite(tiny).frames[0];
	assert.ok(frame);
	const img = renderFrame(frame, colours, 8);
	assert.deepEqual([img.w, img.h], [16, 16]);
	assert.deepEqual([...img.rgba.subarray(0, 4)], [0xf4, 0xf0, 0xe3, 255]);
	const at = (x: number, y: number) => [
		...img.rgba.subarray((y * 16 + x) * 4, (y * 16 + x) * 4 + 4),
	];
	assert.equal(at(0, 8)[3], 0);
	assert.deepEqual(at(8, 8), [0x83, 0x90, 0x85, 255]);
});
