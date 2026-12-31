import { type Layer, NONE } from '../../src/scene/layer.ts';
import { clamp } from '../../src/scene/math.ts';
import type { LayerName, PlaceMeta } from '../../src/scene/place.ts';
import { type Lab, toLab } from './lab.ts';
import type { BuiltPalette } from './palette.ts';

export interface PlanSet {
	tables: Uint8Array;
	sixteen: number[];
}

interface Plan {
	lo: Uint8Array;
	hi: Uint8Array;
	level: Uint8Array;
}

const WIDTH = 256;
const TABLE = 768;
const SAMPLED: readonly LayerName[] = [
	'sky',
	'clouds',
	'far',
	'mid',
	'near',
	'line',
];

const sharpen = (f: number, by: number): number =>
	clamp((f - 0.5) * by + 0.5, 0, 1);

const levelOf = (mix: number): number => {
	const m = Math.fround(mix);
	let n = 0;
	for (let b = 0; b < 16; b++) if (m > (b + 0.5) / 16) n++;
	return n;
};

const dist = (p: Lab, q: Lab): number =>
	(p[0] - q[0]) ** 2 * 1.4 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2;

export function buildPlans(
	pal: BuiltPalette,
	layers: Record<LayerName, Layer>,
	night: PlaceMeta['night'],
): PlanSet {
	const count = pal.rgb.length;

	const nightValue = (i: number): number | null => {
		const name = pal.rampOf[i];
		const spec = name ? night[name] : undefined;
		const rr = name ? pal.ramp[name] : undefined;
		if (!spec || !rr) return null;
		return spec[0] + spec[1] * (rr.n > 1 ? (i - rr.a) / (rr.n - 1) : 0);
	};

	const lab = pal.rgb.map((c) => toLab(c));
	const labOf = (i: number): Lab => {
		const v = lab[i];
		if (!v) throw new Error(`no colour ${i}`);
		return v;
	};

	const sixteen = (): number[] => {
		const weight = new Float64Array(count);
		for (const name of SAMPLED) {
			const px = layers[name].px;
			for (let k = 0; k < px.length; k += 3) {
				const v = px[k] ?? NONE;
				if (v !== NONE) weight[v] = (weight[v] ?? 0) + 1;
			}
		}
		const w = (i: number): number => weight[i] ?? 0;
		const pool: number[] = [];
		for (let i = 0; i < weight.length; i++)
			if (w(i) > 0 && nightValue(i) != null) pool.push(i);
		const first = pool.reduce((m, i) => (w(i) > w(m) ? i : m), pool[0] ?? 0);
		let centres: Lab[] = [labOf(first)];
		while (centres.length < 16) {
			let best = pool[0] ?? 0;
			let score = -1;
			for (const i of pool) {
				const d =
					Math.min(...centres.map((c) => dist(labOf(i), c))) * w(i) ** 0.3;
				if (d > score) {
					score = d;
					best = i;
				}
			}
			centres.push(labOf(best));
		}
		for (let round = 0; round < 14; round++) {
			const sum = centres.map(() => [0, 0, 0, 0]);
			for (const i of pool) {
				let k = 0;
				let d = Infinity;
				centres.forEach((c, n) => {
					const e = dist(labOf(i), c);
					if (e < d) {
						d = e;
						k = n;
					}
				});
				const wt = w(i) ** 0.4;
				const s = sum[k];
				const l = labOf(i);
				if (!s) continue;
				s[0] = (s[0] ?? 0) + l[0] * wt;
				s[1] = (s[1] ?? 0) + l[1] * wt;
				s[2] = (s[2] ?? 0) + l[2] * wt;
				s[3] = (s[3] ?? 0) + wt;
			}
			centres = centres.map((c, n): Lab => {
				const s = sum[n];
				return s?.[3]
					? [(s[0] ?? 0) / s[3], (s[1] ?? 0) / s[3], (s[2] ?? 0) / s[3]]
					: c;
			});
		}
		const out: number[] = [];
		for (const c of centres) {
			let k = -1;
			let d = Infinity;
			for (const i of pool) {
				const e = dist(labOf(i), c);
				if (e < d && !out.includes(i)) {
					d = e;
					k = i;
				}
			}
			if (k >= 0) out.push(k);
		}
		return out;
	};

	const chosen = sixteen();

	const plan = (stage: 0 | 1 | 2, tones: readonly number[]): Plan => {
		const lo = new Uint8Array(WIDTH);
		const hi = new Uint8Array(WIDTH);
		const mix = new Float32Array(WIDTH);
		const level = new Uint8Array(WIDTH);
		for (let i = 0; i < WIDTH; i++) {
			lo[i] = hi[i] = i;
			if (i >= count) continue;
			const v = nightValue(i);
			if (v == null) continue;
			if (stage < 2) {
				const p = clamp(v, 0, 1) * (tones.length - 1);
				const k = Math.min(tones.length - 2, Math.floor(p));
				lo[i] = tones[k] ?? i;
				hi[i] = tones[k + 1] ?? i;
				mix[i] = sharpen(p - k, stage === 0 ? 12 : 4);
				level[i] = levelOf(mix[i] ?? 0);
				continue;
			}
			let best = Infinity;
			const c = labOf(i);
			for (const p of chosen)
				for (const q of chosen) {
					const A = labOf(p);
					const B = labOf(q);
					const far =
						(A[0] - B[0]) ** 2 + (A[1] - B[1]) ** 2 + (A[2] - B[2]) ** 2;
					for (let step = 0; step <= 8; step++) {
						const t = step / 8;
						const cost =
							(A[0] + (B[0] - A[0]) * t - c[0]) ** 2 * 1.6 +
							(A[1] + (B[1] - A[1]) * t - c[1]) ** 2 +
							(A[2] + (B[2] - A[2]) * t - c[2]) ** 2 +
							(t > 0 && t < 1 ? far * 0.22 : 0);
						if (cost < best) {
							best = cost;
							lo[i] = p;
							hi[i] = q;
							mix[i] = sharpen(t, 2.2);
							level[i] = levelOf(mix[i] ?? 0);
						}
					}
				}
		}
		return { lo, hi, level };
	};

	const plansInOrder: Plan[] = [
		plan(0, pal.tones.standard.two),
		plan(1, pal.tones.standard.four),
		plan(2, []),
		plan(0, pal.tones.hard.two),
		plan(1, pal.tones.hard.four),
	];
	const tables = new Uint8Array(5 * TABLE);
	plansInOrder.forEach((p, t) => {
		tables.set(p.lo, t * TABLE);
		tables.set(p.hi, t * TABLE + WIDTH);
		tables.set(p.level, t * TABLE + 2 * WIDTH);
	});
	return { tables, sixteen: chosen };
}
