import type { Put } from '../../../src/scene/actor.ts';

export interface RabbitPose {
	hx: number;
	hy: number;
	pitch: number;
	spine: number;
	sq: number;
	neck: number;
	neckL: number;
	head: number;
	ear: number;
	earF: number;
	tail: number;
	fnx: number;
	fny: number;
	ffx: number;
	ffy: number;
	tnx: number;
	tny: number;
	tna: number;
	tfx: number;
	tfy: number;
	tfa: number;
	blink: number;
	floor: number;
}

type Vec = [number, number];
type Leg = { joint: Vec; end: Vec };
type ForeLeg = Leg & { root: Vec };
type HindLeg = { root: Vec; knee: Vec; heel: Vec; toe: Vec };

interface Geometry {
	H: Vec;
	S: Vec;
	hrx: number;
	hry: number;
	hang: number;
	br: number;
	C: Vec;
	f: Vec;
	d: Vec;
	ha: number;
	snout: Vec;
	nose: Vec;
	eye: Vec;
	tail: Vec;
	earN: [Vec, Vec];
	earF: [Vec, Vec];
	earNdir: Vec;
	foreN: ForeLeg;
	foreF: ForeLeg;
	hindN: HindLeg;
	hindF: HindLeg;
}

const DEG = Math.PI / 180;
const THIGH = 5;
const SHIN = 5.5;
const FOOT = 7.5;
const UPPER = 4.5;
const FORE = 5.5;
const EAR_L = 8.0;
const EAR_F = 6.6;

export function seatedPose(): RabbitPose {
	return {
		hx: -2.5,
		hy: -8,
		pitch: 30,
		spine: 6.9,
		sq: 1,
		neck: 47,
		neckL: 6.1,
		head: 0,
		ear: 0,
		earF: 0,
		tail: 0,
		fnx: 7.5,
		fny: -1.5,
		ffx: 8.3,
		ffy: -1.5,
		tnx: 1.3,
		tny: -1.1,
		tna: 0,
		tfx: 1.9,
		tfy: -1.1,
		tfa: 0,
		blink: 0,
		floor: 0,
	};
}

export const FIELDS = Object.keys(seatedPose()) as (keyof RabbitPose)[];

function len(x: number, y: number): number {
	return Math.sqrt(x * x + y * y);
}

function sdCircle(px: number, py: number, c: Vec, r: number): number {
	return len(px - c[0], py - c[1]) - r;
}

function sdEllipse(
	px: number,
	py: number,
	c: Vec,
	rx: number,
	ry: number,
	ang: number,
): number {
	const dx = px - c[0];
	const dy = py - c[1];
	const ca = Math.cos(ang);
	const sa = Math.sin(ang);
	const qx = dx * ca - dy * sa;
	const qy = dx * sa + dy * ca;
	const k0 = len(qx / rx, qy / ry);
	const k1 = len(qx / (rx * rx), qy / (ry * ry));
	if (k1 < 1e-9) return -Math.min(rx, ry);
	return (k0 * (k0 - 1)) / k1;
}

function sdCapsule(
	px: number,
	py: number,
	a: Vec,
	b: Vec,
	ra: number,
	rb: number,
): number {
	const bx = b[0] - a[0];
	const by = b[1] - a[1];
	const l2 = bx * bx + by * by;
	let t = l2 > 0 ? ((px - a[0]) * bx + (py - a[1]) * by) / l2 : 0;
	// biome-ignore lint/complexity/useMathMinMax: the ternary keeps the sketch's arithmetic and its NaN behaviour
	t = t < 0 ? 0 : t > 1 ? 1 : t;
	return len(px - a[0] - bx * t, py - a[1] - by * t) - (ra + (rb - ra) * t);
}

function smin(a: number, b: number, k: number): number {
	const h = Math.max(k - Math.abs(a - b), 0) / k;
	return Math.min(a, b) - h * h * k * 0.25;
}

function add(a: Vec, b: Vec, s: number): Vec {
	return [a[0] + b[0] * s, a[1] + b[1] * s];
}

function ik(root: Vec, target: Vec, l1: number, l2: number, bend: number): Leg {
	const dx = target[0] - root[0];
	const dy = target[1] - root[1];
	const d = len(dx, dy);
	const dmax = l1 + l2 - 0.01;
	const dmin = Math.abs(l1 - l2) + 0.01;
	// biome-ignore lint/complexity/useMathMinMax: the ternary keeps the sketch's arithmetic and its NaN behaviour
	const dc = d < dmin ? dmin : d > dmax ? dmax : d;
	const a = Math.atan2(dy, dx);
	let c = (l1 * l1 + dc * dc - l2 * l2) / (2 * l1 * dc);
	// biome-ignore lint/complexity/useMathMinMax: the ternary keeps the sketch's arithmetic and its NaN behaviour
	c = c < -1 ? -1 : c > 1 ? 1 : c;
	const b = Math.acos(c) * bend;
	const joint: Vec = [
		root[0] + Math.cos(a + b) * l1,
		root[1] + Math.sin(a + b) * l1,
	];
	const ja = Math.atan2(target[1] - joint[1], target[0] - joint[0]);
	let end: Vec = [joint[0] + Math.cos(ja) * l2, joint[1] + Math.sin(ja) * l2];
	if (d <= dmax) end = [target[0], target[1]];
	return { joint, end };
}

function build(p: RabbitPose): Geometry {
	const pa = p.pitch * DEG;
	const fb: Vec = [Math.cos(pa), -Math.sin(pa)];
	const db: Vec = [Math.sin(pa), Math.cos(pa)];
	const H: Vec = [p.hx, p.hy];
	const S = add(H, fb, p.spine);
	const sq = p.sq;
	const hrx = 6.6 * Math.sqrt(sq);
	const hry = 6.1 / Math.sqrt(sq);
	const hang = -(p.pitch - 30) * 0.6 * DEG;
	const br = 6 * (6.9 / p.spine) ** 0.45;
	const na = (p.pitch + p.neck) * DEG;
	const C: Vec = [S[0] + Math.cos(na) * p.neckL, S[1] - Math.sin(na) * p.neckL];
	const ha = p.head * DEG;
	const f: Vec = [Math.cos(ha), -Math.sin(ha)];
	const d: Vec = [-f[1], f[0]];
	const snout = add(add(C, f, 5), d, 1.2);
	const nose = add(add(C, f, 7.9), d, 0.7);
	const eye = add(add(C, f, 2.9), d, -0.1);
	const tdir = Math.atan2(-0.24, -0.97) + ((p.pitch - 30) * 0.6 - p.tail) * DEG;
	const tx = Math.cos(tdir);
	const ty = -Math.sin(tdir);
	const hc = Math.cos(hang);
	const hs = Math.sin(hang);
	const lx = tx * hc - ty * hs;
	const ly = tx * hs + ty * hc;
	const rr = 1 / Math.sqrt((lx / hrx) * (lx / hrx) + (ly / hry) * (ly / hry));
	const tail: Vec = [H[0] + tx * (rr + 1.4), H[1] + ty * (rr + 1.4)];
	const nb = add(add(C, f, -4), d, -4.3);
	const fbse = add(add(C, f, 1.2), d, -4.6);
	const ean = (p.ear + 16) * DEG;
	const eaf = (p.ear + p.earF - 7) * DEG;
	const earN: [Vec, Vec] = [
		nb,
		[nb[0] - Math.sin(ean) * EAR_L, nb[1] - Math.cos(ean) * EAR_L],
	];
	const earF: [Vec, Vec] = [
		fbse,
		[fbse[0] - Math.sin(eaf) * EAR_F, fbse[1] - Math.cos(eaf) * EAR_F],
	];
	const earNdir: Vec = [-Math.sin(ean), -Math.cos(ean)];
	const A = add(add(S, fb, 1.5), db, 2.5);
	const Af = add(A, [1, -0.3], 1);
	const foreN: ForeLeg = { ...ik(A, [p.fnx, p.fny], UPPER, FORE, 1), root: A };
	const foreF: ForeLeg = {
		...ik(Af, [p.ffx, p.ffy], UPPER, FORE, 1),
		root: Af,
	};
	const J = add(add(H, fb, 0.5), db, 1);
	const hind = (toeX: number, toeY: number, a: number): HindLeg => {
		const ar = a * DEG;
		const toe: Vec = [toeX, toeY];
		const heel: Vec = [toeX - Math.cos(ar) * FOOT, toeY + Math.sin(ar) * FOOT];
		const r = ik(J, heel, THIGH, SHIN, -1);
		const dx = toe[0] - heel[0];
		const dy = toe[1] - heel[1];
		return {
			root: J,
			knee: r.joint,
			heel: r.end,
			toe: [r.end[0] + dx, r.end[1] + dy],
		};
	};
	const hindN = hind(p.tnx, p.tny, p.tna);
	const hindF = hind(p.tfx, p.tfy, p.tfa);
	return {
		H,
		S,
		hrx,
		hry,
		hang,
		br,
		C,
		f,
		d,
		ha,
		snout,
		nose,
		eye,
		tail,
		earN,
		earF,
		earNdir,
		foreN,
		foreF,
		hindN,
		hindF,
	};
}

function sdFore(leg: ForeLeg, px: number, py: number): number {
	const b = sdCapsule(px, py, leg.joint, leg.end, 1.9, 1.5);
	const pc: Vec = [leg.end[0] + 1.0, leg.end[1] + 0.05];
	const c = sdEllipse(px, py, pc, 2.2, 1.5, 0);
	return smin(b, c, 1.2);
}

function sdUpperArm(leg: ForeLeg, px: number, py: number): number {
	return sdCapsule(px, py, leg.root, leg.joint, 2.4, 2.0);
}

function sdShinFoot(leg: HindLeg, px: number, py: number): number {
	const b = sdCapsule(px, py, leg.knee, leg.heel, 1.8, 1.3);
	const c = sdCapsule(px, py, leg.heel, leg.toe, 1.3, 1.15);
	return smin(b, c, 1.0);
}

function sdThigh(leg: HindLeg, px: number, py: number): number {
	return sdCapsule(px, py, leg.root, leg.knee, 3.0, 2.0);
}

function sdHead(g: Geometry, px: number, py: number): number {
	const h = sdCircle(px, py, g.C, 5.7);
	const s = sdEllipse(px, py, g.snout, 3.3, 2.7, g.ha);
	return smin(h, s, 2.0);
}

function sdBody(g: Geometry, px: number, py: number): number {
	const a = sdEllipse(px, py, g.H, g.hrx, g.hry, g.hang);
	const b = sdCapsule(px, py, g.H, g.S, g.br * 0.95, g.br);
	const t = sdThigh(g.hindN, px, py);
	const u = sdUpperArm(g.foreN, px, py);
	return smin(smin(smin(a, b, 3), t, 1.5), u, 1.5);
}

const NEAR_EAR = 1;
const NEAR_FORE = 2;
const NEAR_HIND = 3;
const TAIL = 4;
const HEAD = 5;
const BODY = 6;
const FAR_FORE = 7;
const FAR_HIND = 8;
const FAR_EAR = 9;

function owner(g: Geometry, px: number, py: number): number {
	if (sdCapsule(px, py, g.earN[0], g.earN[1], 2.0, 2.5) < 0) return NEAR_EAR;
	if (sdFore(g.foreN, px, py) < 0) return NEAR_FORE;
	if (sdCircle(px, py, g.tail, 2.6) < 0) return TAIL;
	const h = sdHead(g, px, py);
	const b = sdBody(g, px, py);
	if (h < 0) return HEAD;
	if (smin(h, b, 4.5) < 0) return BODY;
	if (sdShinFoot(g.hindN, px, py) < 0) return NEAR_HIND;
	if (sdFore(g.foreF, px, py) < 0 || sdUpperArm(g.foreF, px, py) < 0)
		return FAR_FORE;
	if (sdShinFoot(g.hindF, px, py) < 0 || sdThigh(g.hindF, px, py) < 0)
		return FAR_HIND;
	if (sdCapsule(px, py, g.earF[0], g.earF[1], 1.9, 1.7) < 0) return FAR_EAR;
	return 0;
}

function bounds(g: Geometry): [number, number, number, number] {
	const pts = [
		g.H,
		g.S,
		g.C,
		g.snout,
		g.tail,
		g.earN[1],
		g.earF[1],
		g.foreN.end,
		g.foreF.end,
		g.foreN.joint,
		g.foreF.joint,
		g.hindN.toe,
		g.hindN.heel,
		g.hindN.knee,
		g.hindF.toe,
		g.hindF.heel,
		g.hindF.knee,
	];
	let x0 = 1e9;
	let x1 = -1e9;
	let y0 = 1e9;
	let y1 = -1e9;
	for (const [px, py] of pts) {
		x0 = Math.min(x0, px);
		x1 = Math.max(x1, px);
		y0 = Math.min(y0, py);
		y1 = Math.max(y1, py);
	}
	const m = 10;
	return [
		Math.floor(x0 - m),
		Math.ceil(x1 + m),
		Math.floor(y0 - m),
		Math.ceil(y1 + m),
	];
}

export function draw(put: Put, x: number, y: number, pose: RabbitPose): void {
	const g = build(pose);
	const [i0, i1, j0, j1] = bounds(g);
	const W = i1 - i0 + 1;
	const Hh = j1 - j0 + 1;
	const grid = new Uint8Array(W * Hh);
	for (let j = j0; j <= j1; j++) {
		for (let i = i0; i <= i1; i++) {
			grid[(j - j0) * W + (i - i0)] =
				j > pose.floor ? 0 : owner(g, i + 0.5, j - 0.5);
		}
	}
	const at = (i: number, j: number): number => {
		if (i < i0 || i > i1 || j < j0 || j > j1) return 0;
		return grid[(j - j0) * W + (i - i0)] ?? 0;
	};
	const ex = Math.floor(g.eye[0]);
	const ey = Math.floor(g.eye[1] + 1);
	const nn = g.earNdir;
	for (let j = j0; j <= j1; j++) {
		for (let i = i0; i <= i1; i++) {
			const o = at(i, j);
			if (!o) continue;
			const px = i + 0.5;
			const py = j - 0.5;
			const below = at(i, j + 1);
			const right = at(i + 1, j);
			const dr = at(i + 1, j + 1);
			let slot = 'k5';
			if (o === HEAD || o === BODY) {
				if (!below) {
					slot =
						!at(i - 1, j + 1) && !at(i + 1, j + 1) && o === BODY ? 'k3' : 'k4';
				} else if (!dr && !right) {
					slot = 'k4';
				} else if (!dr && o === BODY) {
					slot = 'k4';
				} else if (
					o === BODY &&
					(right === NEAR_FORE || below === NEAR_HIND || below === NEAR_FORE)
				) {
					slot = 'k4';
				} else if (o === BODY && sdHead(g, px - 0.6, py - 1.6) < 0) {
					slot = 'k4';
				}
				if (o === HEAD) {
					if (sdCircle(px, py, g.nose, 1.15) < 0 && !at(i + 1, j - 1))
						slot = 'r2';
				}
			} else if (o === TAIL) {
				if (
					!below ||
					below === BODY ||
					(right === BODY && at(i + 1, j - 1) !== TAIL)
				)
					slot = 'k4';
			} else if (o === NEAR_FORE || o === NEAR_HIND) {
				if (!below) slot = 'k4';
				else if (!right && !dr) slot = 'k4';
			} else if (o === NEAR_EAR) {
				const e0 = g.earN[0];
				const e1 = g.earN[1];
				const ia = add(add(e0, nn, 1.0), [g.f[0], g.f[1]], 0.7);
				const ib = add(add(e1, nn, -0.7), [g.f[0], g.f[1]], 0.7);
				if (sdCapsule(px, py, ia, ib, 0.95, 1.0) < 0) {
					const t = ((px - e0[0]) * nn[0] + (py - e0[1]) * nn[1]) / EAR_L;
					slot = t > 0.72 ? 'r3' : 'r2';
				}
			} else if (o === FAR_FORE || o === FAR_HIND) {
				slot = !below || (!right && !dr) ? 'k3' : 'k4';
			} else if (o === FAR_EAR) {
				slot = !right || !dr ? 'k3' : 'k4';
			}
			put(x + i, y + j, slot);
		}
	}
	const eyeCells: Vec[] = pose.blink
		? [
				[-1, 1],
				[0, 1],
				[1, 1],
			]
		: [
				[0, -1],
				[1, -1],
				[-1, 0],
				[0, 0],
				[1, 0],
				[-1, 1],
				[0, 1],
				[1, 1],
			];
	for (const [di, dj] of eyeCells) {
		const ci = ex + di;
		const cj = ey + dj;
		if (at(ci, cj) === HEAD) put(x + ci, y + cj, pose.blink ? 'k3' : 'k0');
	}
}
