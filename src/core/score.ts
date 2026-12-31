import type { Stage } from './types.ts';

export const MAX_BITS = 8;
export const RANKS = [1, 2, 4, 8, 16, 24, 32, 48] as const;
export type Rank = 0 | (typeof RANKS)[number];

const GLYPHS = '·▁▂▃▄▅▆▇█';

export function totalBits(bits: readonly number[]): number {
	return bits.reduce((sum, b) => sum + b, 0);
}

export function rankOf(total: number): Rank {
	let rank: Rank = 0;
	for (const r of RANKS) if (total >= r) rank = r;
	return rank;
}

export function stageOf(total: number): Stage {
	if (total >= 8) return 3;
	if (total >= 4) return 2;
	if (total >= 2) return 1;
	return 0;
}

export function glyphOf(bits: number): string {
	if (!Number.isInteger(bits) || bits < 0 || bits > MAX_BITS) {
		throw new RangeError(`bits out of range: ${bits}`);
	}
	return GLYPHS.charAt(bits);
}
