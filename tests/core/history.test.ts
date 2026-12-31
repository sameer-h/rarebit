import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import {
	isDayRecord,
	longestStreak,
	streak,
	summarise,
	toRecord,
} from '../../src/core/history.ts';
import { record } from './history-helpers.ts';
import {
	accept,
	answer,
	begin,
	confirm,
	perl,
	play,
	python,
} from './round-helpers.ts';

test('a finished round becomes a small record', () => {
	const { state } = play([
		begin({ n: 3 }),
		...answer('python', accept(python), 5000, 1),
		{ type: 'next', ms: 6000 },
		{ type: 'typed', ms: 40_000, draft: 'prel' },
		{ type: 'tick', ms: 60_000 },
		{ type: 'verdict', ms: 60_010, seq: 2, verdict: confirm(perl) },
		{ type: 'next', ms: 61_000 },
		{ type: 'tick', ms: 200_000 },
		{ type: 'next', ms: 201_000 },
	]);
	assert.deepEqual(toRecord(state), {
		day: 20_800,
		total: 6,
		bits: [1, 5, 0],
		ids: ['python', 'perl', null],
		corrected: [false, true, false],
		relaxed: false,
		closed: false,
	});
	assert.throws(() => toRecord(play([begin()]).state), RangeError);
});
test('a streak counts back from today, or from yesterday, over days with a started round', () => {
	assert.equal(streak([10, 11, 12], 12), 3);
	assert.equal(streak([10, 11, 12], 13), 3);
	assert.equal(streak([10, 11, 12], 14), 0);
	assert.equal(streak([8, 10, 11, 12], 12), 3);
	assert.equal(streak([12, 10, 11, 11], 12), 3);
	assert.equal(streak([11, 12, 13, 14], 12), 2);
	assert.equal(streak([], 12), 0);
});
test('the longest streak is the longest run of days in a row', () => {
	assert.equal(longestStreak([1, 2, 3, 7, 8, 20]), 3);
	assert.equal(longestStreak([5, 5, 5]), 1);
	assert.equal(longestStreak([]), 0);
});
test('a streak is never longer than the longest streak or the number of days', () => {
	fc.assert(
		fc.property(
			fc.array(fc.integer({ min: 0, max: 60 }), { maxLength: 40 }),
			fc.integer({ min: 0, max: 61 }),
			(days, today) => {
				const s = streak(days, today);
				return s <= longestStreak(days) && s <= new Set(days).size;
			},
		),
	);
});
test('the summary is worked out from the records', () => {
	const s = summarise([
		record(1, [1, 1, 2, 0, 0, 0]),
		record(2, [8, 1, 0, 3, 7, 8]),
		record(3, [8, 8, 8, 8, 8, 8], {
			ids: ['a0', 'e1', 'e2', 'e3', 'e4', 'e5'],
		}),
	]);
	assert.equal(s.played, 3);
	assert.equal(s.best, 48);
	assert.ok(Math.abs(s.mean - 79 / 3) < 1e-9);
	assert.deepEqual(s.ranks, { 4: 1, 24: 1, 48: 1 });
	assert.deepEqual(s.eggs, ['a0', 'a5', 'e1', 'e2', 'e3', 'e4', 'e5']);
	assert.deepEqual(summarise([]), {
		played: 0,
		best: 0,
		mean: 0,
		ranks: {},
		eggs: [],
	});
});
test('only a well-formed record is a record', () => {
	assert.ok(
		isDayRecord(JSON.parse(JSON.stringify(record(20_803, [8, 1, 0, 3, 7, 8])))),
	);
	const good = record(20_803, [1, 0]);
	const broken: unknown[] = [
		null,
		[],
		{ ...good, day: 1.5 },
		{ ...good, total: 9 },
		{ ...good, bits: [9, 0] },
		{ ...good, ids: ['a0'] },
		{ ...good, ids: ['a0', 'x'] },
		{ ...good, corrected: [false] },
		{ ...good, relaxed: 'no' },
		{ ...good, bits: [], ids: [], corrected: [], total: 0 },
	];
	for (const bad of broken)
		assert.equal(isDayRecord(bad), false, JSON.stringify(bad));
});
