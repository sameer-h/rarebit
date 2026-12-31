import { bayer, clamp } from './math.ts';

export interface Ramp {
	a: number;
	n: number;
}

export interface Palette {
	rgb: [number, number, number][];
	slot: Record<string, number>;
	ramp: Record<string, Ramp>;
	rampOf: (string | null)[];
}

export function pick(
	p: Palette,
	name: string,
	v: number,
	x: number,
	y: number,
): number {
	const r = p.ramp[name];
	if (!r) throw new Error(`no ramp ${name}`);
	const q = clamp(v, 0, 1) * (r.n - 1);
	const i = Math.floor(q);
	return r.a + Math.min(r.n - 1, q - i > bayer(x, y) ? i + 1 : i);
}

export function shift(p: Palette, idx: number, by: number): number {
	const name = p.rampOf[idx];
	if (!name) return idx;
	const r = p.ramp[name];
	if (!r) return idx;
	return clamp(idx + by, r.a, r.a + r.n - 1);
}
