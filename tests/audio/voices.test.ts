import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pulseHarmonics } from '../../src/audio/voices.ts';

test('pulse harmonics follow 4/(nπ)·sin(nπ·duty)', () => {
	const half = pulseHarmonics(0.5, 4);
	const quarter = pulseHarmonics(0.25, 4);
	assert.equal(half[0], 0);
	assert.ok(Math.abs((half[1] ?? Number.NaN) - 1.2732395) < 1e-6);
	assert.ok(Math.abs(half[2] ?? Number.NaN) < 1e-6);
	assert.ok(Math.abs((quarter[1] ?? Number.NaN) - 0.9003163) < 1e-6);
	assert.equal(half.length, 5);
});
