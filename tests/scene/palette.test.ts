import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { pick, shift } from '../../src/scene/palette.ts';
import { parsePalette } from '../../tools/theme/pal.ts';
import { testPalette } from './helpers.ts';
import { loadOracle } from './oracle.ts';

const hexOf = (c: readonly number[]) =>
	`#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;

test("the built palette is the sketch's, entry for entry, with the amber night after it", () => {
	const { Wire } = loadOracle();
	const pal = testPalette();
	assert.deepEqual(pal.rgb.slice(0, 242), Wire.PAL);
	assert.deepEqual(pal.slot, Wire.SLOT);
	assert.deepEqual(pal.ramp, Wire.RAMP);
	assert.deepEqual(
		pal.rampOf.slice(0, 242),
		Array.from({ length: 242 }, (_, i) => Wire.RAMP_OF[i] ?? null),
	);
	assert.equal(pal.rgb.length, 248);
	assert.deepEqual(pal.tones, {
		standard: { four: [236, 237, 238, 239], two: [240, 241] },
		hard: { four: [242, 243, 244, 245], two: [246, 247] },
	});
	assert.deepEqual(pal.rgb.slice(236).map(hexOf), [
		'#06100f',
		'#0d2125',
		'#1a3d46',
		'#38707c',
		'#0a1a1d',
		'#1a3d46',
		'#0b0803',
		'#1f1505',
		'#47310c',
		'#8a6519',
		'#170f04',
		'#47310c',
	]);
	assert.deepEqual(pal.rampOf.slice(236), [
		null,
		null,
		null,
		null,
		null,
		null,
		null,
		null,
		null,
		null,
		null,
		null,
	]);
	assert.deepEqual(pal.lantern, {
		level: [6, 7, 8, 9, 10, 11, 12, 13],
		core: [220, 222, 224, 226, 228, 230, 232, 234],
		halo: [221, 223, 225, 227, 229, 231, 233, 235],
	});
});
test("the game's own 20 colours come first and are read from the theme's palette file", () => {
	const pal = testPalette();
	const game = parsePalette(
		readFileSync('themes/rarebit/palette.pal', 'utf8'),
	).slots;
	assert.deepEqual(Object.keys(pal.slot).slice(0, 20), [...game.keys()]);
	[...game.values()].forEach((hex, i) => {
		assert.equal(hexOf(pal.rgb[i] ?? []), hex);
	});
	assert.doesNotMatch(
		readFileSync('themes/rarebit/places/fields/palette.ts', 'utf8'),
		/#09100d|#f4f0e3/i,
	);
});
test('pick and shift move along a ramp as the sketch does, and a colour outside any ramp stays put', () => {
	const { Wire } = loadOracle();
	const pal = testPalette();
	for (const name of Object.keys(Wire.RAMP))
		for (const v of [-0.2, 0, 0.13, 0.5, 0.77, 1, 1.4])
			for (const [x, y] of [
				[0, 0],
				[1, 2],
				[3, 3],
				[10, 7],
			] as const)
				assert.equal(
					pick(pal, name, v, x, y),
					Wire.pick(name, v, x, y),
					`${name} ${v}`,
				);
	for (let i = 0; i < 242; i++)
		for (const by of [-9, -3, -1, 0, 1, 2, 3, 12])
			assert.equal(shift(pal, i, by), Wire.shift(i, by), `${i} ${by}`);
	for (let i = 242; i < 248; i++) assert.equal(shift(pal, i, 3), i);
});
