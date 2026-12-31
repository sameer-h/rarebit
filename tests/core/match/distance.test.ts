import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import {
	allowedEdits,
	digitRuns,
	osaDistance,
} from '../../../src/core/match/distance.ts';

function reference(a: string, b: string): number {
	const x = [...a];
	const y = [...b];
	const d = Array.from({ length: x.length + 1 }, (_, i) =>
		Array.from({ length: y.length + 1 }, (_, j) =>
			i === 0 ? j : j === 0 ? i : 0,
		),
	);
	for (let i = 1; i <= x.length; i++)
		for (let j = 1; j <= y.length; j++) {
			const cost = x[i - 1] === y[j - 1] ? 0 : 1;
			let v = Math.min(
				(d[i - 1]?.[j] ?? 0) + 1,
				(d[i]?.[j - 1] ?? 0) + 1,
				(d[i - 1]?.[j - 1] ?? 0) + cost,
			);
			if (i > 1 && j > 1 && x[i - 1] === y[j - 2] && x[i - 2] === y[j - 1])
				v = Math.min(v, (d[i - 2]?.[j - 2] ?? 0) + 1);
			(d[i] as number[])[j] = v;
		}
	return d[x.length]?.[y.length] ?? 0;
}

test('known distances, with a swap of neighbours counted once', () => {
	const cases: [string, string, number][] = [
		['', '', 0],
		['abc', 'abc', 0],
		['ab', 'ba', 1],
		['pyhton', 'python', 1],
		['closure', 'clojure', 1],
		['stase', 'stash', 1],
		['stash', 'stage', 2],
		['kitten', 'sitting', 3],
		['ca', 'abc', 3],
		['', 'abc', 3],
	];
	for (const [a, b, d] of cases)
		assert.equal(osaDistance(a, b, 9), d, `${a} ${b}`);
});
test('past the limit the result is the limit plus one', () => {
	assert.equal(osaDistance('kitten', 'sitting', 2), 3);
	assert.equal(osaDistance('a', 'abcdefgh', 2), 3);
	assert.equal(osaDistance('abc', 'abd', 0), 1);
	assert.equal(osaDistance('abc', 'abc', 0), 0);
});
test('a character outside the basic plane counts as one', () => {
	assert.equal(osaDistance('a𝒳b', 'ab', 5), 1);
});
test('it agrees with a plain full-table version, in both directions', () => {
	const word = fc.string({
		unit: fc.constantFrom('a', 'b', 'c', 'd'),
		maxLength: 8,
	});
	fc.assert(
		fc.property(word, word, fc.integer({ min: 0, max: 4 }), (a, b, max) => {
			const want = Math.min(reference(a, b), max + 1);
			return osaDistance(a, b, max) === want && osaDistance(b, a, max) === want;
		}),
	);
});
test('short keys allow no typo, middling keys one, long keys two', () => {
	assert.deepEqual([1, 4, 5, 8, 9, 30].map(allowedEdits), [0, 0, 1, 1, 2, 2]);
});
test('digit runs are read in order', () => {
	assert.deepEqual(['python', 'sha256', 'x8664v2', 'http1.1'].map(digitRuns), [
		'',
		'256',
		'8664,2',
		'1,1',
	]);
});
