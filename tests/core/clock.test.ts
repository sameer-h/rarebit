import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import {
	countWords,
	elapsedMs,
	GIVE_BACK_MS,
	HINT_AT_MS,
	LIMIT_MS,
	readBeatMs,
	repin,
	SAVE_EVERY_MS,
	type Stamp,
	startTimer,
} from '../../src/core/clock.ts';

const at = (ms: number, session = 's1'): Stamp => ({
	wall: 1_000_000 + ms,
	mono: 5_000 + ms,
	session,
});

test('limits, give-back, hint and save times are the design values', () => {
	assert.deepEqual(LIMIT_MS, { standard: 45_000, hard: 30_000 });
	assert.deepEqual(
		[GIVE_BACK_MS, HINT_AT_MS, SAVE_EVERY_MS],
		[3000, 25_000, 1000],
	);
});
test('the read beat is 2 s plus a quarter second a word, 7 s at most', () => {
	assert.deepEqual(
		[-3, 0, 4, 20, 40].map(readBeatMs),
		[2000, 2000, 3000, 7000, 7000],
	);
});
test('words are runs of characters between spaces', () => {
	assert.equal(countWords('Name a web browser'), 4);
	assert.equal(countWords('  Name   a\tUnix command\n'), 4);
	assert.equal(countWords(''), 0);
});
test('elapsed time is the larger of the wall gap and the monotonic gap', () => {
	const t = startTimer(at(0));
	assert.equal(elapsedMs(t, at(1500)), 1500);
	assert.equal(
		elapsedMs(t, { wall: 1_000_000 - 3_600_000, mono: 6500, session: 's1' }),
		1500,
	);
	assert.equal(
		elapsedMs(t, { wall: 1_009_000, mono: 6500, session: 's1' }),
		9000,
	);
});
test('the monotonic reading of another session is ignored, and time never runs backwards', () => {
	const t = startTimer(at(0));
	assert.equal(
		elapsedMs(t, { wall: 1_002_000, mono: 999_999, session: 's2' }),
		2000,
	);
	assert.equal(elapsedMs(t, { wall: 999_950, mono: 3, session: 's2' }), 0);
});
test('re-pinning keeps the time used and counts on from the new stamp', () => {
	const pinned = repin(startTimer(at(0)), at(12_000));
	assert.deepEqual(pinned, { anchor: at(12_000), base: 12_000 });
	const reload: Stamp = {
		wall: 1_000_000 - 3_600_000,
		mono: 50,
		session: 's2',
	};
	const again = repin(pinned, reload);
	assert.equal(again.base, 12_000);
	assert.equal(
		elapsedMs(again, {
			wall: reload.wall + 10_000,
			mono: 10_050,
			session: 's2',
		}),
		22_000,
	);
});
test('a reading that is not a finite number adds nothing', () => {
	const t = startTimer(at(0));
	assert.equal(
		elapsedMs(t, { wall: Number.NaN, mono: Number.NaN, session: 's1' }),
		0,
	);
	assert.equal(
		elapsedMs(t, {
			wall: Number.POSITIVE_INFINITY,
			mono: 5010,
			session: 's1',
		}),
		10,
	);
});
test('within a session, elapsed time never falls and is never less than the monotonic gap', () => {
	fc.assert(
		fc.property(
			fc.integer({ min: 0, max: 100_000 }),
			fc.integer({ min: 0, max: 100_000 }),
			fc.integer({ min: -5_000_000, max: 5_000_000 }),
			(a, b, skew) => {
				const t = startTimer(at(0));
				const first = {
					wall: 1_000_000 + a + skew,
					mono: 5_000 + a,
					session: 's1',
				};
				const later = {
					wall: 1_000_000 + a + b + skew,
					mono: 5_000 + a + b,
					session: 's1',
				};
				return (
					elapsedMs(t, later) >= elapsedMs(t, first) && elapsedMs(t, first) >= a
				);
			},
		),
	);
});
