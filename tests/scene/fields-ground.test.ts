import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NONE } from '../../src/scene/layer.ts';
import { LAYERS, poleX } from '../../src/scene/place.ts';
import { fieldsMeta } from '../../themes/rarebit/places/fields/meta.ts';
import { paintFields } from '../../themes/rarebit/places/fields/paint.ts';
import { testPainted, testPalette } from './helpers.ts';
import { loadOracle } from './oracle.ts';

test("the middle ground, the meadow and the front strip are the sketch's, pixel for pixel", () => {
	const { Wire } = loadOracle();
	const { layers, chimneys, ground } = testPainted();
	for (const name of ['sky', 'clouds', 'far', 'mid', 'near', 'front'] as const)
		assert.ok(
			Buffer.from(layers[name].px).equals(Buffer.from(Wire.WORLD[name].px)),
			name,
		);
	assert.deepEqual(chimneys, [
		[354, 251],
		[941, 249],
	]);
	assert.deepEqual(chimneys, Wire.WORLD.mid.chimneys);
	assert.deepEqual(
		ground,
		Array.from(
			{ length: 17 },
			(_, i) => Math.round(Wire.meadowTop(Wire.POLE_X(i))) + 16,
		),
	);
});

test("the line keeps the sketch's fourteen poles and adds three more", () => {
	const { Wire } = loadOracle();
	const mine = testPainted().layers.line;
	const theirs = Wire.WORLD.line;
	let differing = 0;
	for (let y = 0; y < 422; y++)
		for (let x = 0; x < 1677; x++)
			if (mine.px[y * 2200 + x] !== theirs.px[y * 2200 + x]) differing++;
	assert.equal(differing, 0);
	for (const pole of [14, 15, 16]) {
		const at = 216 * 2200 + poleX(fieldsMeta, pole);
		assert.notEqual(mine.px[at], NONE, `pole ${pole}`);
		assert.equal(theirs.px[at], NONE, `pole ${pole}`);
	}
});

test('every painted pixel is in the palette, and the place uses at least half of its 256 colours', () => {
	const pal = testPalette();
	const used = new Set<number>();
	for (const name of LAYERS)
		for (const v of testPainted().layers[name].px)
			if (v !== NONE) {
				assert.ok(v < pal.rgb.length);
				used.add(v);
			}
	assert.ok(used.size >= 128 && used.size <= 256, String(used.size));
});

test('painting twice gives the same place', () => {
	const again = paintFields(testPalette());
	for (const name of LAYERS)
		assert.ok(
			Buffer.from(again.layers[name].px).equals(
				Buffer.from(testPainted().layers[name].px),
			),
			name,
		);
});
