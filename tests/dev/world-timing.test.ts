import assert from 'node:assert/strict';
import test from 'node:test';
import { timingOf, timingText } from '../../src/dev/world/timing.ts';

test('the readout gives the script time and the time between frames, each with its worst', () => {
	assert.equal(timingOf([], []), null);
	assert.equal(timingOf([3], []), null);
	const t = timingOf([2, 3, 4], [16, 34, 40]);
	assert.deepEqual(t, {
		count: 3,
		work: 3,
		worstWork: 4,
		gap: 30,
		worstGap: 40,
	});
	assert.deepEqual(t === null ? null : timingText(t), [
		'Script time over the last 3 frames: mean 3.00 ms, worst 4.00 ms.',
		'Frames arrive every 30.0 ms (33 a second), worst gap 40.0 ms.',
	]);
});
