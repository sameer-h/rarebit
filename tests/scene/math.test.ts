import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { makeLayer, NONE } from '../../src/scene/layer.ts';
import {
	BAYER,
	bayer,
	cell,
	clamp,
	fbm,
	gauss,
	hash,
	sag,
	vnoise,
} from '../../src/scene/math.ts';
import { loadOracle } from './oracle.ts';

test("the dither cells, the hash, the noise and the wire curve are the sketch's", () => {
	const { Wire } = loadOracle();
	assert.deepEqual(
		BAYER,
		[0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5],
	);
	for (let y = -5; y < 9; y++)
		for (let x = -5; x < 9; x++) {
			assert.equal(cell(x, y), BAYER[(y & 3) * 4 + (x & 3)]);
			assert.equal(bayer(x, y), Wire.bayer(x, y));
		}
	const whole = fc.integer({ min: -4000, max: 9000 });
	const real = fc.double({ min: -300, max: 3400, noNaN: true });
	const seed = fc.integer({ min: 0, max: 200 });
	fc.assert(
		fc.property(
			whole,
			whole,
			seed,
			(x, y, s) => hash(x, y, s) === Wire.hash(x, y, s),
		),
	);
	fc.assert(
		fc.property(
			real,
			real,
			seed,
			(x, y, s) =>
				vnoise(x, y, s) === Wire.vnoise(x, y, s) &&
				fbm(x, y, s, 3) === Wire.fbm(x, y, s, 3) &&
				fbm(x, y, s, 5) === Wire.fbm(x, y, s, 5),
		),
	);
	fc.assert(
		fc.property(
			real,
			fc.double({ min: 1, max: 1500, noNaN: true }),
			(d, s) => gauss(d, s) === Wire.gauss(d, s),
		),
	);
	fc.assert(
		fc.property(
			real,
			real,
			real,
			(v, a, b) => clamp(v, a, b) === Wire.clamp(v, a, b),
		),
	);
	assert.equal(sag(130, 250, 181, 12, 181), Wire.sag(130, 250, 181, 12, 181));
});
test('a layer starts empty, rounds to the nearest pixel and ignores writes outside itself', () => {
	const l = makeLayer(4, 3);
	assert.equal(l.px.length, 12);
	assert.ok(l.px.every((v) => v === NONE));
	l.set(1.4, 1.6, 7);
	assert.equal(l.get(1, 2), 7);
	l.set(-1, 0, 9);
	l.set(4, 0, 9);
	l.set(0, 3, 9);
	assert.equal(l.px.filter((v) => v === 9).length, 0);
	assert.deepEqual([l.get(-1, 0), l.get(9, 9)], [NONE, NONE]);
	l.rect(2, 0, 5, 2, 3);
	assert.deepEqual([l.get(2, 0), l.get(3, 1), l.get(1, 0)], [3, 3, NONE]);
	const m = makeLayer(6, 6);
	m.line(0, 0, 5, 5, 1);
	assert.deepEqual(
		[0, 1, 2, 3, 4, 5].map((i) => m.get(i, i)),
		[1, 1, 1, 1, 1, 1],
	);
});
