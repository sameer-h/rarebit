import type { Effect, RoundState } from '../core/round.ts';

export function bitsOf(state: RoundState): number[] {
	return state.results.map((r) => (r.kind === 'answer' ? r.bits : 0));
}

export function bitsShown(state: RoundState, lit: number | null): number {
	const bits = bitsOf(state);
	let total = 0;
	for (const [i, b] of bits.entries())
		total +=
			lit !== null && i === bits.length - 1 ? Math.max(0, Math.min(lit, b)) : b;
	return total;
}

export type SceneCall = { call: 'answer'; bits: number } | { call: 'shown' };

export function sceneCallOf(effect: Effect): SceneCall | null {
	if (effect.type === 'locked')
		return effect.result.kind === 'answer'
			? { call: 'answer', bits: effect.result.bits }
			: null;
	if (effect.type === 'shown') return { call: 'shown' };
	return null;
}

export function openingOf(
	started: boolean,
	state: RoundState | null,
): 'begin' | 'restore' | null {
	if (state === null) return null;
	return started ? 'begin' : 'restore';
}

export type LitEvent =
	| { type: 'locked'; fast: boolean }
	| { type: 'land'; lit: number }
	| { type: 'finish' }
	| { type: 'shown' }
	| { type: 'opened' };

export function litAfter(lit: number | null, e: LitEvent): number | null {
	switch (e.type) {
		case 'locked':
			return e.fast ? null : 0;
		case 'land':
			return lit === null ? null : e.lit;
		default:
			return null;
	}
}
