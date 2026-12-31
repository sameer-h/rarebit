import type { RoundState } from './round.ts';
import { MAX_BITS, rankOf } from './score.ts';

export interface DayRecord {
	day: number;
	total: number;
	bits: number[];
	ids: (string | null)[];
	corrected: boolean[];
	relaxed: boolean;
	closed: boolean;
}

export function toRecord(state: RoundState): DayRecord {
	if (state.phase !== 'done') {
		throw new RangeError('a record needs a finished round');
	}
	const bits: number[] = [];
	const ids: (string | null)[] = [];
	const corrected: boolean[] = [];
	for (const result of state.results) {
		if (result.kind === 'answer') {
			bits.push(result.bits);
			ids.push(result.id);
			corrected.push(result.corrected);
		} else {
			bits.push(0);
			ids.push(null);
			corrected.push(false);
		}
	}
	return {
		day: state.day,
		total: bits.reduce((a, b) => a + b, 0),
		bits,
		ids,
		corrected,
		relaxed: state.relaxed,
		closed: state.closed,
	};
}

export function isDayRecord(value: unknown): value is DayRecord {
	if (typeof value !== 'object' || value === null || Array.isArray(value)) {
		return false;
	}
	const { day, total, bits, ids, corrected, relaxed, closed } = value as Record<
		string,
		unknown
	>;
	if (!Number.isInteger(day) || !Number.isInteger(total)) return false;
	if (typeof relaxed !== 'boolean' || typeof closed !== 'boolean') return false;
	if (
		!Array.isArray(bits) ||
		!Array.isArray(ids) ||
		!Array.isArray(corrected)
	) {
		return false;
	}
	const n = bits.length;
	if (n < 1 || ids.length !== n || corrected.length !== n) return false;
	let sum = 0;
	for (let i = 0; i < n; i++) {
		const b: unknown = bits[i];
		const id: unknown = ids[i];
		if (typeof b !== 'number' || !Number.isInteger(b)) return false;
		if (b < 0 || b > MAX_BITS) return false;
		if (b === 0 ? id !== null : typeof id !== 'string') return false;
		if (typeof corrected[i] !== 'boolean') return false;
		sum += b;
	}
	return sum === total;
}

export function streak(days: readonly number[], today: number): number {
	const set = new Set(days.filter((d) => d <= today));
	let day = set.has(today) ? today : today - 1;
	let count = 0;
	while (set.has(day)) {
		count++;
		day--;
	}
	return count;
}

export function longestStreak(days: readonly number[]): number {
	const sorted = [...new Set(days)].sort((a, b) => a - b);
	let best = 0;
	let run = 0;
	let previous: number | null = null;
	for (const day of sorted) {
		run = previous !== null && day === previous + 1 ? run + 1 : 1;
		if (run > best) best = run;
		previous = day;
	}
	return best;
}

export function summarise(records: readonly DayRecord[]): {
	played: number;
	best: number;
	mean: number;
	ranks: Record<number, number>;
	eggs: string[];
} {
	const ranks: Record<number, number> = {};
	const eggs = new Set<string>();
	let best = 0;
	let sum = 0;
	for (const r of records) {
		sum += r.total;
		if (r.total > best) best = r.total;
		const rank = rankOf(r.total);
		if (rank > 0) ranks[rank] = (ranks[rank] ?? 0) + 1;
		r.bits.forEach((b, i) => {
			const id = r.ids[i];
			if (b === MAX_BITS && typeof id === 'string') eggs.add(id);
		});
	}
	return {
		played: records.length,
		best,
		mean: records.length === 0 ? 0 : sum / records.length,
		ranks,
		eggs: [...eggs].sort(),
	};
}
