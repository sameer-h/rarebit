import type { Round, Stage } from '../../src/core/types.ts';
import { hexToOklab } from './colour.ts';
import type { Palette, Slot } from './pal.ts';

export function resolveStage(
	p: Palette,
	stage: Stage,
	round: Round,
): Map<Slot, string> {
	const out = new Map<Slot, string>();
	const hex = (s: Slot): string => p.slots.get(s) as string;
	if (stage === 3) {
		for (const s of p.slots.keys()) out.set(s, hex(s));
		return out;
	}
	const allowed = p.allowed[round][stage];
	for (const slot of p.slots.keys()) {
		if (allowed.includes(slot)) {
			out.set(slot, hex(slot));
			continue;
		}
		const me = hexToOklab(hex(slot));
		let pool = allowed;
		let cost = (c: { L: number; a: number; b: number }): number =>
			Math.abs(c.L - me.L);
		if (stage === 2) {
			const same = allowed.filter((s) => s[0] === slot[0]);
			if (same.length > 0) pool = same;
			cost = (c) => Math.hypot(c.L - me.L, c.a - me.a, c.b - me.b);
		}
		let best: Slot | undefined;
		let bestCost = Number.POSITIVE_INFINITY;
		for (const cand of pool) {
			const d = cost(hexToOklab(hex(cand)));
			if (d < bestCost) {
				best = cand;
				bestCost = d;
			}
		}
		if (best === undefined)
			throw new Error(`no allowed colours at stage ${stage} (${round})`);
		out.set(slot, hex(best));
	}
	for (const o of p.overrides)
		if (o.stage === stage && o.round === round) out.set(o.from, hex(o.to));
	return out;
}
