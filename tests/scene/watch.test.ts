import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createWatch } from '../../src/scene/watch.ts';

test('a scene that stays under 20 frames a second is given up; a slow start, a phone held to 30 and a slept tab are not', () => {
	const slowStart = createWatch();
	for (let i = 0; i < 120; i++) assert.equal(slowStart.frame(80), false);
	for (let i = 0; i < 400; i++) assert.equal(slowStart.frame(16.7), false);
	const capped = createWatch();
	for (let i = 0; i < 900; i++)
		assert.equal(capped.frame(i % 30 === 0 ? 66.7 : 33.4), false);
	const slow = createWatch();
	const seen: boolean[] = [];
	for (let i = 0; i < 300; i++) seen.push(slow.frame(60));
	assert.equal(seen.indexOf(true), 299);
	assert.equal(slow.frame(16.7), true);
	const slept = createWatch();
	for (let i = 0; i < 300; i++) slept.frame(16.7);
	assert.equal(slept.frame(60_000), false);
	for (const junk of [0, -1, Number.NaN, Number.POSITIVE_INFINITY])
		assert.equal(slept.frame(junk), false);
});
