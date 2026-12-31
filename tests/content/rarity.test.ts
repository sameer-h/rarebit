import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import fc from 'fast-check';
import {
	autoLevels,
	levelShares,
	percentiles,
	type RarityInput,
	rate,
	sameComposite,
	shares,
} from '../../tools/content/rarity.ts';

const SIGNALS = ['panel', 'views', 'langs', 'so'] as const;

const ratedWithTies = fc
	.array(fc.constantFrom(0, 1, 2, 5, 9), { minLength: 16, maxLength: 200 })
	.chain((first) =>
		fc.tuple(
			fc.constant(first),
			fc.array(fc.constantFrom(0, 1, 2, 5, 9), {
				minLength: first.length * 3,
				maxLength: first.length * 3,
			}),
		),
	)
	.map(([panel, rest]) => ({
		round: 'hard' as const,
		used: [...SIGNALS],
		answers: panel.map((p, i) => ({
			id: `id${String(i).padStart(3, '0')}`,
			values: {
				panel: p,
				views: rest[i * 3] ?? 0,
				langs: rest[i * 3 + 1] ?? 0,
				so: rest[i * 3 + 2] ?? 0,
			},
		})),
		picks: [],
		eggs: [],
		overrides: [],
	}));

const close = (a: number, b: number) =>
	assert.ok(Math.abs(a - b) < 1e-6, `${a} is not ${b}`);

test('a percentile is the place among the others, with ties sharing a place', () => {
	assert.deepEqual(percentiles([10, 20, 20, 40]), [0, 0.5, 0.5, 1]);
	assert.deepEqual(percentiles([5]), [1]);
	assert.deepEqual(percentiles([3, 3, 3]), [0.5, 0.5, 0.5]);
	assert.deepEqual(percentiles([]), []);
});

test('shares fall with rank and sum to one', () => {
	const four = shares(4, 1.2);
	[0.460601, 0.249521, 0.16663, 0.123248].forEach((v, i) => {
		close(four[i] ?? 0, v);
	});
	close(shares(4, 1.4)[0] ?? 0, 0.497689);
	assert.deepEqual(shares(1, 1.4), [1]);
	assert.deepEqual(shares(0, 1.4), []);
});

test('a level is one more for each rarer half of the crowd', () => {
	assert.deepEqual(autoLevels(shares(4, 1.2)), [1, 1, 2, 4]);
	const count = (n: number, slope: number) => {
		const c = [0, 0, 0, 0, 0, 0, 0];
		for (const l of autoLevels(shares(n, slope)))
			c[l - 1] = (c[l - 1] ?? 0) + 1;
		return c;
	};
	assert.deepEqual(count(100, 1.2), [6, 14, 22, 22, 16, 9, 11]);
	assert.deepEqual(count(100, 1.4), [4, 8, 16, 21, 20, 14, 17]);
	assert.deepEqual(count(16, 1.2), [3, 4, 3, 3, 2, 1, 0]);
});

test('for any list, the first answer is level 1, levels never fall, and 40 answers use all seven', () => {
	fc.assert(
		fc.property(
			fc.integer({ min: 1, max: 2000 }),
			fc.constantFrom(1.2, 1.4),
			(n, slope) => {
				const levels = autoLevels(shares(n, slope));
				assert.equal(levels[0], 1);
				for (let i = 1; i < n; i++)
					assert.ok((levels[i] ?? 0) >= (levels[i - 1] ?? 0));
				if (n >= 40) assert.equal(new Set(levels).size, 7);
			},
		),
	);
});

test('four answers, rated for the hard round', () => {
	const rows = rate({
		round: 'hard',
		used: ['panel', 'views', 'langs', 'so'],
		answers: [
			{ id: 'd', values: { panel: 0.2, views: 10, langs: 2, so: 0 } },
			{ id: 'c', values: { panel: 1, views: 5000, langs: 10, so: null } },
			{ id: 'b', values: { panel: 3.2, views: 900, langs: 60, so: 100 } },
			{ id: 'a', values: { panel: 4.4, views: 1000, langs: 50, so: 500 } },
		],
		picks: ['c'],
		eggs: [],
		overrides: [{ id: 'd', level: 5 }],
	});
	assert.deepEqual(
		rows.map((r) => [r.id, r.rank, r.auto, r.level, r.flags]),
		[
			['a', 0, 1, 1, []],
			['b', 1, 1, 1, []],
			['c', 2, 2, 2, ['pick?']],
			['d', 3, 4, 5, []],
		],
	);
	[0.906667, 0.79, 0.574167, 0.079167].forEach((v, i) => {
		close(rows[i]?.composite ?? 0, v);
	});
	assert.deepEqual(rows[2]?.signals, {
		panel: 0.333333,
		views: 1,
		langs: 0.333333,
		so: 0.166667,
	});
	close(
		rows.reduce((sum, r) => sum + r.share, 0),
		1,
	);
});

test('an egg is level 8 whatever else is said about it, and weights are shared among the signals used', () => {
	const answers = ['a', 'b', 'c'].map((id, i) => ({
		id,
		values: { panel: 3 - i, views: i },
	}));
	const rows = rate({
		round: 'standard',
		used: ['panel', 'views'],
		answers,
		picks: ['c'],
		eggs: ['c'],
		overrides: [{ id: 'c', level: 3 }],
	});
	assert.equal(rows.find((r) => r.id === 'c')?.level, 8);
	close(rows[0]?.composite ?? 0, 0.7 * ((0.4 * 1 + 0.25 * 0) / 0.65) + 0.3 * 1);
});

test('the shares on each level add up by level', () => {
	assert.deepEqual(
		levelShares([
			{ share: 0.5, level: 1 },
			{ share: 0.25, level: 1 },
			{ share: 0.25, level: 8 },
		]),
		[0.75, 0, 0, 0, 0, 0, 0, 0.25],
	);
});

test('for any hard-round input, rows are sorted by snapped composite then id, ranked in order, and independent of input order', () => {
	const snap = (x: number) => Math.round(x * 1e9) / 1e9;
	const value = fc.integer({ min: 0, max: 3 });
	fc.assert(
		fc.property(
			fc.array(
				fc.record({ panel: value, views: value, langs: value, so: value }),
				{
					minLength: 2,
					maxLength: 30,
				},
			),
			(valueRows) => {
				const answers = valueRows.map((values, i) => ({
					id: `id${String(i).padStart(2, '0')}`,
					values,
				}));
				const input = {
					round: 'hard' as const,
					used: ['panel', 'views', 'langs', 'so'] as (
						| 'panel'
						| 'views'
						| 'langs'
						| 'so'
					)[],
					picks: [],
					eggs: [],
					overrides: [],
				};
				const rows = rate({ ...input, answers });
				rows.forEach((row, i) => {
					assert.equal(row.rank, i);
				});
				for (let i = 1; i < rows.length; i++) {
					const before = rows[i - 1];
					const after = rows[i];
					if (!before || !after) throw new Error('missing row');
					const x = snap(before.composite);
					const y = snap(after.composite);
					assert.ok(x > y || (x === y && before.id < after.id));
				}
				assert.deepEqual(
					rate({ ...input, answers: [...answers].reverse() }),
					rows,
				);
			},
		),
		{ numRuns: 3000 },
	);
});

const tiedStored = (
	valueRows: { panel: number; views: number; langs: number; so: number }[],
) =>
	rate({
		round: 'hard',
		used: ['panel', 'views', 'langs', 'so'],
		answers: valueRows.map((values, i) => ({
			id: `id${String(i).padStart(2, '0')}`,
			values,
		})),
		picks: [],
		eggs: [],
		overrides: [],
	});

test('two rows tied on a rounding boundary store the same composite (nine answers, ranks 2 and 3)', () => {
	const rows = tiedStored([
		{ panel: 0, views: 0, langs: 0, so: 2 },
		{ panel: 3, views: 1, langs: 3, so: 2 },
		{ panel: 0, views: 2, langs: 3, so: 0 },
		{ panel: 3, views: 1, langs: 1, so: 2 },
		{ panel: 0, views: 2, langs: 0, so: 2 },
		{ panel: 3, views: 2, langs: 0, so: 1 },
		{ panel: 0, views: 3, langs: 1, so: 1 },
		{ panel: 1, views: 0, langs: 3, so: 1 },
		{ panel: 0, views: 3, langs: 0, so: 2 },
	]);
	assert.deepEqual([rows[2]?.id, rows[3]?.id], ['id05', 'id07']);
	assert.equal(rows[2]?.composite, rows[3]?.composite);
});

test('two rows tied on a rounding boundary store the same composite (nine answers, ranks 4 and 5)', () => {
	const rows = tiedStored([
		{ panel: 1, views: 0, langs: 0, so: 1 },
		{ panel: 2, views: 0, langs: 2, so: 0 },
		{ panel: 3, views: 2, langs: 3, so: 3 },
		{ panel: 3, views: 0, langs: 0, so: 1 },
		{ panel: 1, views: 1, langs: 0, so: 2 },
		{ panel: 0, views: 2, langs: 0, so: 1 },
		{ panel: 2, views: 2, langs: 0, so: 1 },
		{ panel: 0, views: 1, langs: 2, so: 2 },
		{ panel: 1, views: 2, langs: 2, so: 3 },
	]);
	assert.deepEqual([rows[4]?.id, rows[5]?.id], ['id01', 'id07']);
	assert.equal(rows[4]?.composite, rows[5]?.composite);
});

test('an answer whose page views sit exactly 0.25 above its other signals is flagged, and 0.125 is not', () => {
	const views = [0, 2, 4, 1, 3, 5, 6, 7, 8];
	const rows = rate({
		round: 'standard',
		used: ['panel', 'views'],
		answers: views.map((v, i) => ({
			id: String.fromCharCode(97 + i),
			values: { panel: i, views: v },
		})),
		picks: [],
		eggs: [],
		overrides: [],
	});
	assert.deepEqual(
		rows.filter((r) => r.flags.includes('pick?')).map((r) => r.id),
		['c'],
	);
});

test('answers with the same composite get the same level', () => {
	fc.assert(
		fc.property(ratedWithTies, (input) => {
			const rows = rate(input);
			for (const a of rows)
				for (const b of rows)
					if (a.composite === b.composite) assert.equal(a.auto, b.auto);
		}),
	);
});

test('a tie takes the level of its commonest rank', () => {
	const share = shares(120, 1.2);
	const tied = share.map((_, r) => r > 62);
	const levels = autoLevels(share, tied);
	assert.deepEqual(new Set(levels.slice(62)), new Set([autoLevels(share)[62]]));
});

test('with no ties the levels are what they were', () => {
	const share = shares(61, 1.2);
	assert.deepEqual(
		autoLevels(
			share,
			share.map(() => false),
		),
		autoLevels(share),
	);
});

test('over lists with many ties, levels never fall as rank rises and the first answer is level 1', () => {
	fc.assert(
		fc.property(ratedWithTies, (input) => {
			const rows = rate(input);
			assert.equal(rows[0]?.auto, 1);
			for (let i = 1; i < rows.length; i++)
				assert.ok((rows[i]?.auto ?? 0) >= (rows[i - 1]?.auto ?? 0));
		}),
	);
});

test('the tie at the front of a list is level 1, and a later tie takes the level of its first rank', () => {
	const rows = rate({
		round: 'hard',
		used: ['panel'],
		answers: Array.from({ length: 20 }, (_, i) => ({
			id: `a${String(i).padStart(2, '0')}`,
			values: { panel: i < 8 ? 1 : 0 },
		})),
		picks: [],
		eggs: [],
		overrides: [],
	});
	const share = shares(20, 1.2);
	const alone = autoLevels(share);
	assert.deepEqual(
		new Set(rows.slice(8).map((r) => r.auto)),
		new Set([alone[8]]),
	);
	assert.deepEqual(new Set(rows.slice(0, 8).map((r) => r.auto)), new Set([1]));
});

const panelOnlyAnswers = [
	{ id: 'big', values: { panel: 3, views: 90000, langs: 120 } },
	{ id: 'a', values: { panel: 5, views: 100, langs: 5 } },
	{ id: 'b', values: { panel: 4, views: 900, langs: 40 } },
	{ id: 'c', values: { panel: 2, views: 50, langs: 3 } },
	{ id: 'd', values: { panel: 1, views: 10, langs: null } },
];

const standardInput = {
	round: 'standard' as const,
	used: ['panel', 'views', 'langs'] as ('panel' | 'views' | 'langs')[],
	picks: [],
	eggs: [],
	overrides: [],
};

test('an input with no panelOnly gives the rows it always gave', () => {
	const rows = rate({
		...standardInput,
		answers: [
			{ id: 'a', values: { panel: 4, views: 100, langs: 5 } },
			{ id: 'b', values: { panel: 3, views: 900, langs: 40 } },
			{ id: 'c', values: { panel: 2, views: 50, langs: 3 } },
			{ id: 'd', values: { panel: 1, views: 10, langs: null } },
		],
	});
	assert.deepEqual(rows, [
		{
			id: 'b',
			signals: { panel: 0.666667, views: 1, langs: 1 },
			composite: 0.890196,
			rank: 0,
			share: 0.497689,
			auto: 1,
			flags: [],
			level: 1,
		},
		{
			id: 'a',
			signals: { panel: 1, views: 0.666667, langs: 0.666667 },
			composite: 0.876471,
			rank: 1,
			share: 0.243427,
			auto: 1,
			flags: [],
			level: 1,
		},
		{
			id: 'c',
			signals: { panel: 0.333333, views: 0.333333, langs: 0.333333 },
			composite: 0.333333,
			rank: 2,
			share: 0.151981,
			auto: 2,
			flags: [],
			level: 2,
		},
		{
			id: 'd',
			signals: { panel: 0, views: 0, langs: 0 },
			composite: 0,
			rank: 3,
			share: 0.106903,
			auto: 4,
			flags: [],
			level: 4,
		},
	]);
	assert.deepEqual(
		rate({ ...standardInput, answers: panelOnlyAnswers, panelOnly: [] }),
		rate({ ...standardInput, answers: panelOnlyAnswers }),
	);
});

test('a panelOnly answer counts for its panel percentile alone', () => {
	const free = rate({ ...standardInput, answers: panelOnlyAnswers });
	assert.equal(free[0]?.id, 'big');
	const rows = rate({
		...standardInput,
		answers: panelOnlyAnswers,
		panelOnly: ['big'],
	});
	const big = rows.find((r) => r.id === 'big');
	close(big?.composite ?? 0, 0.5);
	assert.deepEqual(big?.signals, { panel: 0.5 });
	assert.deepEqual(
		rows.map((r) => r.id),
		['b', 'a', 'big', 'c', 'd'],
	);
	assert.ok(
		(panelOnlyAnswers.find((x) => x.id === 'a')?.values.panel ?? 0) >
			(panelOnlyAnswers.find((x) => x.id === 'big')?.values.panel ?? 0),
	);
});

test('the others are rated as if a panelOnly answer were not on the list, but its panel percentile counts everyone', () => {
	const rows = rate({
		...standardInput,
		answers: panelOnlyAnswers,
		panelOnly: ['big'],
	});
	const without = rate({
		...standardInput,
		answers: panelOnlyAnswers.filter((a) => a.id !== 'big'),
	});
	for (const other of without) {
		const row = rows.find((r) => r.id === other.id);
		assert.equal(row?.signals.views, other.signals.views);
		assert.equal(row?.signals.langs, other.signals.langs);
	}
	assert.equal(rows.find((r) => r.id === 'a')?.signals.panel, 1);
	assert.equal(without.find((r) => r.id === 'a')?.signals.panel, 1);
	assert.equal(rows.find((r) => r.id === 'c')?.signals.panel, 0.25);
	assert.equal(without.find((r) => r.id === 'c')?.signals.panel, 0.333333);
});

test('a panelOnly answer never carries pick?, even when its views would have earned it', () => {
	const input = {
		...standardInput,
		answers: [
			{ id: 'big', values: { panel: 2, views: 90000, langs: 2 } },
			{ id: 'a', values: { panel: 5, views: 100, langs: 5 } },
			{ id: 'b', values: { panel: 4, views: 900, langs: 40 } },
			{ id: 'c', values: { panel: 3, views: 50, langs: 3 } },
		],
	};
	assert.deepEqual(rate(input).find((r) => r.id === 'big')?.flags, ['pick?']);
	const rows = rate({ ...input, panelOnly: ['big'] });
	assert.deepEqual(rows.find((r) => r.id === 'big')?.flags, []);
});

const crowdFiller = Array.from({ length: 18 }, (_, i) => ({
	id: `f${String(i).padStart(2, '0')}`,
	values: { panel: 1, views: i + 1, crowd: i + 1 },
}));

const crowdAnswers = [
	{ id: 'seen', values: { panel: 1, views: 1000, crowd: 0 } },
	{ id: 'typed', values: { panel: 1, views: 999, crowd: 100 } },
	...crowdFiller,
];

const rankOf = (rows: { id: string; rank: number }[], id: string) =>
	rows.find((r) => r.id === id)?.rank ?? -1;

test('with crowd listed, an answer many type and few pages show outranks one nobody types, and without it the order is the reverse', () => {
	const base = {
		round: 'standard' as const,
		answers: crowdAnswers,
		picks: [],
		eggs: [],
		overrides: [],
	};
	const without = rate({ ...base, used: ['panel', 'views'] });
	assert.ok(rankOf(without, 'seen') < rankOf(without, 'typed'));
	const withCrowd = rate({ ...base, used: ['panel', 'views', 'crowd'] });
	assert.ok(rankOf(withCrowd, 'typed') < rankOf(withCrowd, 'seen'));
	assert.equal(withCrowd.find((r) => r.id === 'typed')?.signals.crowd, 1);
});

test('a panelOnly answer is rated on the panel and the crowd, and not on pages or editions', () => {
	const answers = [
		{ id: 'p', values: { panel: 5, views: 0, langs: 0, crowd: 0 } },
		{ id: 'q', values: { panel: 5, views: 0, langs: 0, crowd: 50 } },
		...Array.from({ length: 8 }, (_, i) => ({
			id: `z${i}`,
			values: { panel: i, views: 100 - i, langs: i, crowd: i },
		})),
	];
	const base = {
		round: 'standard' as const,
		answers,
		picks: [],
		eggs: [],
		overrides: [],
		panelOnly: ['p', 'q'],
	};
	const without = rate({ ...base, used: ['panel', 'views', 'langs'] });
	assert.ok(rankOf(without, 'p') < rankOf(without, 'q'));
	const withCrowd = rate({
		...base,
		used: ['panel', 'views', 'langs', 'crowd'],
	});
	assert.ok(rankOf(withCrowd, 'q') < rankOf(withCrowd, 'p'));
	assert.deepEqual(
		Object.keys(withCrowd.find((r) => r.id === 'q')?.signals ?? {}).sort(),
		['crowd', 'panel'],
	);
});

const fixed: { name: string; input: RarityInput; rows: unknown }[] = JSON.parse(
	readFileSync('tests/content/rate-rows.json', 'utf8'),
);

test('four inputs that do not list crowd get exactly the rows written down in the fixture', () => {
	assert.equal(fixed.length, 4);
	for (const { name, input, rows } of fixed) {
		assert.deepEqual(rate(input), rows, name);
	}
});

test('an Easter egg inside a tie keeps level 8 and the answers tied with it share their own level', () => {
	const values = [9, 8, 7, 6, 5, 5, 5, 4, 3, 2, 1, 0];
	const rows = rate({
		round: 'hard',
		used: ['panel'],
		answers: values.map((panel, i) => ({
			id: `id${String(i).padStart(2, '0')}`,
			values: { panel },
		})),
		picks: [],
		eggs: ['id05'],
		overrides: [],
	});
	const tied = rows.filter((r) => ['id04', 'id05', 'id06'].includes(r.id));
	assert.equal(tied.length, 3);
	assert.equal(new Set(tied.map((r) => r.composite)).size, 1);
	const byId = new Map(rows.map((r) => [r.id, r]));
	assert.equal(byId.get('id05')?.level, 8);
	assert.equal(byId.get('id04')?.level, byId.get('id04')?.auto);
	assert.equal(byId.get('id04')?.level, byId.get('id06')?.level);
	assert.equal(byId.get('id05')?.auto, byId.get('id04')?.auto);
	assert.ok((byId.get('id04')?.level ?? 8) < 8);
});

test('two composites are the same when they agree to nine decimal places', () => {
	assert.equal(sameComposite(0.5, 0.5 + 1e-10), true);
	assert.equal(sameComposite(0.5, 0.5 + 1e-8), false);
});
