import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { glyphOf, rankOf, stageOf, totalBits } from '../../src/core/score.ts';

test('rank is the largest of 1, 2, 4, 8, 16, 24, 32 and 48 that the total reaches', () => {
	assert.deepEqual(
		[0, 1, 2, 3, 4, 7, 8, 15, 16, 23, 24, 31, 32, 47, 48].map(rankOf),
		[0, 1, 2, 2, 4, 4, 8, 8, 16, 16, 24, 24, 32, 32, 48],
	);
});
test('the colour stage is 0 below 2 bits, 1 from 2, 2 from 4 and 3 from 8', () => {
	assert.deepEqual(
		[0, 1, 2, 3, 4, 7, 8, 48].map(stageOf),
		[0, 0, 1, 1, 2, 2, 3, 3],
	);
});
test('glyphs rise with the bits, a miss is a dot, and anything else is refused', () => {
	assert.equal([0, 1, 2, 3, 4, 5, 6, 7, 8].map(glyphOf).join(''), '·▁▂▃▄▅▆▇█');
	for (const bad of [-1, 9, 2.5, Number.NaN])
		assert.throws(() => glyphOf(bad), RangeError);
});
test('totals add up, and six eggs make 48', () => {
	assert.equal(totalBits([8, 1, 0, 3, 7, 8]), 27);
	assert.equal(totalBits([8, 8, 8, 8, 8, 8]), 48);
	assert.equal(totalBits([]), 0);
});
test('rank and stage never fall as the total rises, and rank never exceeds the total', () => {
	fc.assert(
		fc.property(
			fc.integer({ min: 0, max: 47 }),
			(t) =>
				rankOf(t) <= rankOf(t + 1) &&
				stageOf(t) <= stageOf(t + 1) &&
				rankOf(t) <= t,
		),
	);
});
