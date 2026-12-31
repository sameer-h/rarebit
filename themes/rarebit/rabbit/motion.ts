import { FIELDS, type RabbitPose, seatedPose } from './shape.ts';

type Vec = [number, number];
type KeyPose = Partial<RabbitPose> & {
	_fore?: Vec;
	_foreF?: Vec;
	_hind?: [number, number, number];
	_hindF?: [number, number, number];
};
type Keys = [number, KeyPose][];

const DEG = Math.PI / 180;

const at = (a: readonly number[], i: number): number => a[i] ?? 0;

function monotone(xs: number[], ys: number[], x: number): number {
	const n = xs.length;
	if (x <= at(xs, 0)) return at(ys, 0);
	if (x >= at(xs, n - 1)) return at(ys, n - 1);
	let k = 0;
	while (k < n - 2 && x > at(xs, k + 1)) k++;
	const slope = (i: number): number => {
		if (i <= 0 || i >= n - 1) return 0;
		const d0 = (at(ys, i) - at(ys, i - 1)) / (at(xs, i) - at(xs, i - 1));
		const d1 = (at(ys, i + 1) - at(ys, i)) / (at(xs, i + 1) - at(xs, i));
		if (d0 * d1 <= 0) return 0;
		return 2 / (1 / d0 + 1 / d1);
	};
	const h = at(xs, k + 1) - at(xs, k);
	const t = (x - at(xs, k)) / h;
	const m0 = slope(k) * h;
	const m1 = slope(k + 1) * h;
	const t2 = t * t;
	const t3 = t2 * t;
	return (
		(2 * t3 - 3 * t2 + 1) * at(ys, k) +
		(t3 - 2 * t2 + t) * m0 +
		(-2 * t3 + 3 * t2) * at(ys, k + 1) +
		(t3 - t2) * m1
	);
}

function track(keys: [number, number][]): (x: number) => number {
	const xs: number[] = [];
	const ys: number[] = [];
	for (const [kx, ky] of keys) {
		xs.push(kx);
		ys.push(ky);
	}
	return (x) => monotone(xs, ys, x);
}

function bodyRel(p: RabbitPose, k: KeyPose): void {
	const pa = p.pitch * DEG;
	const fb: Vec = [Math.cos(pa), -Math.sin(pa)];
	const db: Vec = [Math.sin(pa), Math.cos(pa)];
	const S: Vec = [p.hx + fb[0] * p.spine, p.hy + fb[1] * p.spine];
	if (k._fore) {
		const a = k._fore;
		p.fnx = S[0] + fb[0] * a[0] + db[0] * a[1];
		p.fny = S[1] + fb[1] * a[0] + db[1] * a[1];
		const b = k._foreF || [a[0] - 1.5, a[1] + 0.5];
		p.ffx = S[0] + fb[0] * b[0] + db[0] * b[1];
		p.ffy = S[1] + fb[1] * b[0] + db[1] * b[1];
	}
	if (k._hind) {
		const h = k._hind;
		p.tnx = p.hx + fb[0] * h[0] + db[0] * h[1];
		p.tny = p.hy + fb[1] * h[0] + db[1] * h[1];
		p.tna = p.pitch + h[2];
		const hf = k._hindF || [h[0] + 1.2, h[1] - 0.6, h[2] + 6];
		p.tfx = p.hx + fb[0] * hf[0] + db[0] * hf[1];
		p.tfy = p.hy + fb[1] * hf[0] + db[1] * hf[1];
		p.tfa = p.pitch + hf[2];
	}
}

function timeline(keys: Keys): (u: number) => RabbitPose {
	const full: [number, RabbitPose][] = [];
	let cur = seatedPose();
	for (const [at0, key] of keys) {
		const p = { ...cur };
		for (const f of FIELDS) {
			const v = key[f];
			if (v !== undefined) p[f] = v;
		}
		bodyRel(p, key);
		full.push([at0, p]);
		cur = p;
	}
	const tracks = FIELDS.map(
		(name) => [name, track(full.map(([kx, kp]) => [kx, kp[name]]))] as const,
	);
	return (u) => {
		const o = seatedPose();
		for (const [name, tr] of tracks) o[name] = tr(u);
		return o;
	};
}

const CROUCH: KeyPose = {
	hx: -2.3,
	hy: -6.8,
	pitch: 23,
	spine: 7.1,
	sq: 1.12,
	neck: 49,
	head: -4,
};

const HOP_KEYS: Keys = [
	[0.0, { ...CROUCH, ear: 0, tail: 0 }],
	[
		0.1,
		{ hx: -2.8, hy: -5.7, pitch: 16, spine: 7.4, sq: 1.24, neck: 48, head: -8 },
	],
	[
		0.16,
		{
			floor: 0,
			hx: 3,
			hy: -9.5,
			pitch: 30,
			spine: 8.8,
			sq: 0.95,
			neck: 35,
			head: 12,
			fnx: 10.5,
			fny: -4.5,
			ffx: 10,
			ffy: -3.2,
			tnx: 1.4,
			tny: -1.0,
			tna: -48,
			tfx: 2.0,
			tfy: -1.0,
			tfa: -44,
		},
	],
	[
		0.22,
		{
			floor: 1,
			hx: 9.5,
			hy: -12,
			pitch: 36,
			spine: 9.6,
			sq: 0.86,
			neck: 25,
			head: 22,
			_fore: [5.5, 1.5],
			tnx: 1.2,
			tny: -0.9,
			tna: -110,
			tfx: 1.8,
			tfy: -0.9,
			tfa: -104,
		},
	],
	[
		0.32,
		{
			floor: 60,
			hx: 8,
			hy: -12.5,
			pitch: 26,
			spine: 10,
			sq: 0.84,
			neck: 18,
			head: 14,
			_fore: [8, 3.5],
			_hind: [-15, 3.5, -170],
		},
	],
	[
		0.42,
		{
			hx: 6,
			hy: -12.5,
			pitch: 12,
			spine: 9.8,
			sq: 0.86,
			neck: 20,
			head: 4,
			_fore: [8.5, 4.5],
			_hind: [-14, 5, -175],
		},
	],
	[
		0.52,
		{
			hx: 3.5,
			hy: -12,
			pitch: 0,
			spine: 9,
			sq: 0.94,
			neck: 28,
			head: -4,
			_fore: [7.5, 6.5],
			_hind: [-6, 9, -150],
		},
	],
	[
		0.64,
		{
			hx: 1,
			hy: -11.5,
			pitch: -14,
			spine: 8.6,
			sq: 0.97,
			neck: 40,
			head: -10,
			_fore: [4, 7.5],
			_hind: [2, 8, -40],
		},
	],
	[
		0.74,
		{
			floor: 60,
			hx: -2,
			hy: -11,
			pitch: -24,
			spine: 9.2,
			sq: 0.95,
			neck: 52,
			head: -12,
			_fore: [3.5, 9],
			_hind: [4, 6.5, 0],
		},
	],
	[
		0.8,
		{
			floor: 1,
			hx: -4.5,
			hy: -10.5,
			pitch: -22,
			spine: 9.4,
			sq: 0.97,
			neck: 60,
			head: -10,
			fnx: 7.5,
			fny: -1.5,
			ffx: 8.3,
			ffy: -1.5,
			_hind: [4, 6, 10],
		},
	],
	[
		0.86,
		{
			floor: 0,
			hx: -3.2,
			hy: -7.0,
			pitch: 6,
			spine: 8.0,
			sq: 1.12,
			neck: 44,
			head: -12,
			tnx: 1.3,
			tny: -1.1,
			tna: 0,
			tfx: 1.9,
			tfy: -1.1,
			tfa: 0,
		},
	],
	[
		0.92,
		{
			hx: -2.6,
			hy: -5.6,
			pitch: 15,
			spine: 7.4,
			sq: 1.26,
			neck: 47,
			head: -10,
		},
	],
	[1.0, { ...CROUCH, ear: 0, tail: 0 }],
];

const hopBody = timeline(HOP_KEYS);

const earTrack = track([
	[-0.08, -14],
	[0.0, 0],
	[0.1, 18],
	[0.16, 24],
	[0.22, 40],
	[0.32, 74],
	[0.44, 84],
	[0.54, 74],
	[0.64, 50],
	[0.74, 26],
	[0.8, 16],
	[0.86, -10],
	[0.91, -26],
	[0.96, -14],
	[1.0, 0],
	[1.08, 18],
]);
const tailTrack = track([
	[-0.08, 12],
	[0.0, 0],
	[0.1, -16],
	[0.18, -6],
	[0.24, 24],
	[0.34, 40],
	[0.5, 18],
	[0.66, -10],
	[0.8, -24],
	[0.86, 14],
	[0.91, 34],
	[0.96, 14],
	[1.0, 0],
	[1.08, -16],
]);

function wrapEval(tr: (x: number) => number, u: number): number {
	if (u < 0) u += 1;
	return tr(u);
}

function travelLift(u: number): [number, number] {
	const a = 0.22;
	const b = 0.8;
	if (u <= a) return [0, 0];
	if (u >= b) return [1, 0];
	const s = (u - a) / (b - a);
	const k = 0.5;
	const tr = s - (k * Math.sin(2 * Math.PI * s)) / (2 * Math.PI);
	return [tr, 4 * s * (1 - s)];
}

function clamp01(v: number): number {
	// biome-ignore lint/complexity/useMathMinMax: the ternary keeps the sketch's arithmetic and its NaN behaviour
	return v < 0 ? 0 : v > 1 ? 1 : v;
}

export function hop(u: number): {
	travel: number;
	lift: number;
	pose: RabbitPose;
} {
	u = clamp01(+u || 0);
	const p = hopBody(u);
	p.ear = wrapEval(earTrack, u);
	p.earF = wrapEval(earTrack, u - 0.045) - p.ear;
	p.tail = wrapEval(tailTrack, u);
	p.blink = 0;
	const tl = travelLift(u);
	return { travel: tl[0], lift: tl[1], pose: p };
}

const SETTLE_KEYS: Keys = [
	[0.0, { ...CROUCH }],
	[
		0.3,
		{ hx: -2.6, hy: -8.6, pitch: 34, spine: 7.1, sq: 0.94, neck: 45, head: 3 },
	],
	[
		0.55,
		{
			hx: -2.5,
			hy: -7.8,
			pitch: 28.5,
			spine: 6.85,
			sq: 1.02,
			neck: 47,
			head: -1,
		},
	],
	[
		0.8,
		{
			hx: -2.5,
			hy: -8.1,
			pitch: 30.5,
			spine: 6.9,
			sq: 1.0,
			neck: 47,
			head: 0.3,
		},
	],
	[1.0, seatedPose()],
];
const settleBody = timeline(SETTLE_KEYS);
const settleEar = track([
	[0, 0],
	[0.18, -22],
	[0.42, 10],
	[0.64, -4],
	[0.82, 1.5],
	[1, 0],
]);
const settleTail = track([
	[0, 0],
	[0.2, 18],
	[0.45, -6],
	[0.7, 3],
	[1, 0],
]);

export function settle(v: number): RabbitPose {
	v = clamp01(+v || 0);
	const p = settleBody(v);
	p.ear = settleEar(v);
	p.earF = settleEar(Math.max(0, v - 0.06)) - p.ear;
	p.tail = settleTail(v);
	p.blink = 0;
	return p;
}

export function idle(tMs: number): RabbitPose {
	const t = Math.max(0, +tMs || 0);
	const p = seatedPose();
	const bp = (t % 3600) / 3600;
	if (bp >= 0.35 && bp < 0.8) {
		p.spine += 0.45;
		p.hy -= 0.25;
		p.sq = 0.97;
	}
	const fp = t % 5300;
	if (fp >= 4200 && fp < 4320) {
		p.ear = 18;
		p.earF = -18;
	} else if (fp >= 4320 && fp < 4480) {
		p.ear = -8;
		p.earF = 8;
	}
	const kp = t % 4100;
	if (kp >= 2500 && kp < 2630) p.blink = 1;
	return p;
}
