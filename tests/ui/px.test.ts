import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { pxUnit } from '../../src/ui/px.ts';

test('known devices', () => {
	const k = (dpr: number, vw: number, vh: number) => pxUnit(dpr, vw, vh).k;
	assert.equal(k(2, 390, 844), 3);
	assert.equal(k(3, 393, 852), 5);
	assert.equal(k(1, 1280, 720), 2);
	assert.equal(k(1, 1440, 900), 3);
	assert.equal(k(1.25, 1536, 864), 3);
	assert.equal(k(2.625, 412, 915), 4);
	assert.equal(k(2, 320, 568), 3);
	assert.equal(k(3, 320, 640), 4);
});

test('helper text is a step smaller than the rest wherever it stays readable', () => {
	const fine = (dpr: number, vw: number, vh: number) =>
		Math.round(pxUnit(dpr, vw, vh).finePx * dpr * 1000) / 1000;
	assert.equal(fine(2, 1512, 860), 4);
	assert.equal(fine(3, 393, 852), 4);
	assert.equal(fine(2, 390, 844), 2.5);
	assert.equal(fine(2.625, 412, 915), 3.5);
	assert.equal(fine(1, 1440, 900), 2);
	assert.equal(fine(1, 1280, 720), 2);
	assert.equal(fine(3, 320, 640), 4);
});

test('always whole device pixels, never wider than the screen', () => {
	fc.assert(
		fc.property(
			fc.double({ min: 1, max: 4, noNaN: true }),
			fc.integer({ min: 320, max: 2560 }),
			fc.integer({ min: 480, max: 1600 }),
			(dpr, vw, vh) => {
				const { k, cssPx, finePx } = pxUnit(dpr, vw, vh);
				return (
					Number.isInteger(k) &&
					k >= 1 &&
					Math.abs(cssPx * dpr - k) < 1e-9 &&
					cssPx <= 3 + 1e-9 &&
					196 * cssPx <= vw + 1e-9 &&
					finePx <= cssPx + 1e-9 &&
					(finePx === cssPx || 11 * finePx >= 13 - 1e-9) &&
					finePx >= 0.5 * cssPx &&
					Number.isInteger(Math.round(finePx * dpr * 2e6) / 1e6)
				);
			},
		),
	);
});
