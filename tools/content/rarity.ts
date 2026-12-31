import type { Round } from '../../src/core/types.ts';
import type { RarityRow, SignalName } from './types.ts';

export const WEIGHTS: Record<Round, Record<SignalName, number>> = {
	standard: {
		panel: 0.4,
		views: 0.25,
		langs: 0.2,
		so: 0,
		links: 0,
		crowd: 0.3,
	},
	hard: {
		panel: 0.35,
		views: 0.15,
		langs: 0.25,
		so: 0.25,
		links: 0.25,
		crowd: 0.3,
	},
};

export const SLOPE: Record<Round, number> = { standard: 1.4, hard: 1.2 };

export const TARGETS: readonly number[] = [
	1 / 2,
	1 / 4,
	1 / 8,
	1 / 16,
	1 / 32,
	1 / 64,
	1 / 64,
];

const round6 = (x: number) => Math.round(x * 1e6) / 1e6;

export function percentiles(values: number[]): number[] {
	const n = values.length;
	if (n === 1) return [1];
	return values.map((v) => {
		let below = 0;
		let equal = 0;
		for (const w of values) {
			if (w < v) below++;
			else if (w === v) equal++;
		}
		return (below + (equal - 1) / 2) / (n - 1);
	});
}

export function shares(count: number, slope: number): number[] {
	const raw = Array.from({ length: count }, (_, r) => (r + 1.5) ** -slope);
	const total = raw.reduce((sum, v) => sum + v, 0);
	return raw.map((v) => v / total);
}

export function autoLevels(share: number[], tied: boolean[] = []): number[] {
	const levels: number[] = new Array(share.length);
	let tail = 0;
	for (let r = share.length - 1; r >= 0; r--) {
		tail += share[r] ?? 0;
		const t = Math.min(1, tail);
		levels[r] = Math.min(7, 1 + Math.floor(Math.log2(1 / t) + 1e-9));
	}
	for (let r = 1; r < levels.length; r++) {
		if (tied[r]) levels[r] = levels[r - 1] ?? 1;
	}
	return levels;
}

const snap = (x: number) => Math.round(x * 1e9) / 1e9;

export function sameComposite(a: number, b: number): boolean {
	return snap(a) === snap(b);
}

export interface RarityInput {
	round: Round;
	used: SignalName[];
	answers: {
		id: string;
		values: Partial<Record<SignalName, number | null>>;
	}[];
	picks: string[];
	eggs: string[];
	overrides: { id: string; level: number }[];
	panelOnly?: string[];
}

export function rate(input: RarityInput): RarityRow[] {
	const { round, used, answers } = input;
	const weights = WEIGHTS[round];
	const panelOnly = new Set(input.panelOnly ?? []);
	const percentileBySignal = new Map<SignalName, Map<string, number>>();
	const ofEveryone = (signal: SignalName) =>
		signal === 'panel' || signal === 'crowd';
	for (const signal of used) {
		const among = ofEveryone(signal)
			? answers
			: answers.filter((a) => !panelOnly.has(a.id));
		const ranked = percentiles(among.map((a) => a.values[signal] ?? 0));
		percentileBySignal.set(
			signal,
			new Map(among.map((a, i) => [a.id, ranked[i] ?? 0])),
		);
	}
	const weighted = used.filter((signal) => weights[signal] > 0);
	const weightSum = weighted.reduce((sum, s) => sum + weights[s], 0);

	const scored = answers.map((answer) => {
		const only = panelOnly.has(answer.id);
		const signalsOf = only ? used.filter(ofEveryone) : used;
		const at = (signal: SignalName) =>
			percentileBySignal.get(signal)?.get(answer.id) ?? 0;
		if (only) {
			const own = weighted.filter(ofEveryone);
			const ownSum = own.reduce((sum, s) => sum + weights[s], 0);
			let ownMean = 0;
			let ownHighest = 0;
			for (const signal of own) {
				ownMean += (weights[signal] / ownSum) * at(signal);
				ownHighest = Math.max(ownHighest, at(signal));
			}
			return {
				id: answer.id,
				at,
				signalsOf,
				composite: 0.7 * ownMean + 0.3 * ownHighest,
				flagged: false,
			};
		}
		let mean = 0;
		let highest = 0;
		for (const signal of weighted) {
			mean += (weights[signal] / weightSum) * at(signal);
			highest = Math.max(highest, at(signal));
		}
		const composite = 0.7 * mean + 0.3 * highest;
		const others = used.filter((s) => s !== 'views');
		const flagged =
			used.includes('views') &&
			others.length > 0 &&
			at('views') - others.reduce((sum, s) => sum + at(s), 0) / others.length >=
				0.25 - 1e-9;
		return { id: answer.id, at, signalsOf, composite, flagged };
	});

	scored.sort((a, b) => {
		const d = snap(b.composite) - snap(a.composite);
		if (d !== 0) return d;
		return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
	});

	const share = shares(scored.length, SLOPE[round]);
	const tied = scored.map(
		(item, r) =>
			r > 0 && sameComposite(item.composite, scored[r - 1]?.composite ?? NaN),
	);
	const auto = autoLevels(share, tied);

	return scored.map((item, rank) => {
		const override = input.overrides.find((o) => o.id === item.id);
		const autoLevel = auto[rank] ?? 1;
		const level = input.eggs.includes(item.id)
			? 8
			: override
				? override.level
				: input.picks.includes(item.id)
					? 2
					: autoLevel;
		const signals: Partial<Record<SignalName, number>> = {};
		for (const signal of item.signalsOf)
			signals[signal] = round6(item.at(signal));
		return {
			id: item.id,
			signals,
			composite: round6(snap(item.composite)),
			rank,
			share: round6(share[rank] ?? 0),
			auto: autoLevel,
			flags: item.flagged ? ['pick?'] : [],
			level,
		};
	});
}

export function levelShares(
	rows: { share: number; level: number }[],
): number[] {
	const sums = [0, 0, 0, 0, 0, 0, 0, 0];
	for (const row of rows) {
		const at = row.level - 1;
		if (at >= 0 && at < 8) sums[at] = (sums[at] ?? 0) + row.share;
	}
	return sums;
}
