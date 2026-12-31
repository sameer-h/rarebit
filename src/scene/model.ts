import { MAX_BITS, stageOf } from '../core/score.ts';
import type { Round, Stage } from '../core/types.ts';
import type { Actor } from './actor.ts';
import { clamp, hash } from './math.ts';
import { type PlaceMeta, poleX, type World } from './place.ts';

const SETTLE_MS = 520;
const FOCUS = 0.36;
const LEAD = 26;
const ROUND_BITS = 48;
const LONG_GAP_MS = 250;
const SETTLED_MS = 1000;
const NIGHT_MS = 1000;

export interface ModelState {
	t: number;
	mode: 'home' | 'play';
	round: Round;
	homeT: number;
	dusk: { age: number } | null;
	pending: number | null;
	pole: number;
	bits: number;
	lap: number;
	stage: Stage;
	lamps: (number | null)[];
	litAt: number[];
	queue: number[];
	hop: { from: number; level: number; u: number } | null;
	settle: { v: number } | null;
	hopMs: number;
	lights: number;
	actor: { x: number; y: number; pose: unknown };
	cam: number;
	birds: {
		x: number;
		y: number;
		fly: boolean;
		wing: number;
		vx: number;
		vy: number;
		home: number;
	}[];
	sparks: {
		x: number;
		y: number;
		vx: number;
		vy: number;
		life: number;
		age: number;
		c: number;
	}[];
	bloom: {
		wx: number;
		wy: number;
		age: number;
		to: Stage;
		from: Stage;
	} | null;
	iris: { u: number } | null;
	reduced: boolean;
}

export interface ModelOptions {
	meta: PlaceMeta;
	actor: Actor;
	lantern: World['lantern'];
	vw: number;
	vh: number;
	focusX?: number;
}

export interface Model {
	readonly s: ModelState;
	home(): void;
	begin(round: Round): void;
	answer(bits: number): number;
	step(dt: number): number;
	running(): boolean;
	finish(): number;
	restore(round: Round, results: readonly number[]): void;
	setView(vw: number, vh: number): void;
	setReduced(on: boolean): void;
}

export function poleOf(meta: PlaceMeta, bits: number): number {
	return (bits % meta.span) + 1;
}

export function lapOf(meta: PlaceMeta, bits: number): number {
	return Math.floor(bits / meta.span);
}

const isBits = (n: number): boolean =>
	Number.isInteger(n) && n >= 1 && n <= MAX_BITS;

export function hopMsOf(round: Round, bits: number): number {
	const short = round === 'hard' ? 375 : 417;
	const long = round === 'hard' ? 250 : 278;
	return bits <= 5 ? short : long;
}

export function glowOf(s: ModelState, pole: number): number {
	const since = s.t - (s.litAt[pole] ?? -1e9);
	const clock = since < 420 ? s.t : Math.floor((s.t + 13 * pole) / 66) * 66;
	const flick =
		1 +
		0.05 * Math.sin(clock / 140 + pole * 1.7) +
		0.03 * Math.sin(clock / 53 + pole);
	if (since < 90) return 0.25 + 1.3 * (since / 90);
	if (since < 420) return flick * (1 + 0.55 * (1 - (since - 90) / 330) ** 2);
	return flick;
}

export function createModel(o: ModelOptions): Model {
	const { meta, actor, lantern } = o;
	let vw = o.vw;
	const focus = o.focusX ?? FOCUS;
	const { poles, seat } = meta;
	const seatX = (pole: number) => poleX(meta, pole) + seat.dx;
	const seatY = poles.top + seat.dy;

	function perched(): ModelState['birds'] {
		return meta.birds.map(([x, y, pole]) => ({
			x,
			y,
			fly: false,
			wing: 0,
			vx: 0,
			vy: 0,
			home: pole,
		}));
	}

	function fresh(t: number, reduced: boolean): ModelState {
		const x = seatX(1);
		return {
			t,
			mode: 'home',
			round: 'standard',
			homeT: 0,
			dusk: null,
			pending: null,
			pole: 1,
			bits: 0,
			lap: 0,
			stage: 3,
			lamps: new Array<number | null>(poles.count).fill(null),
			litAt: new Array<number>(poles.count).fill(-1e9),
			queue: [],
			hop: null,
			settle: null,
			hopMs: hopMsOf('standard', 1),
			lights: 0,
			actor: { x, y: seatY, pose: actor.seated() },
			cam: clamp(x - focus * vw, 0, 1e9),
			birds: perched(),
			sparks: [],
			bloom: null,
			iris: null,
			reduced,
		};
	}

	const s: ModelState = fresh(0, false);

	function home() {
		Object.assign(s, fresh(s.t || 0, s.reduced));
	}

	function running(): boolean {
		return s.hop !== null || s.queue.length > 0 || s.pending !== null;
	}

	function aimOf(): number {
		const lead = !s.reduced && (s.hop || s.queue.length) ? LEAD : 0;
		return clamp(
			s.actor.x - focus * vw + lead,
			0,
			poleX(meta, poles.count - 1) - vw + 60,
		);
	}

	function crossesStretch(): boolean {
		return lapOf(meta, s.bits + 1) > lapOf(meta, s.bits);
	}

	function dropPassedBirds() {
		s.birds = s.birds.filter((b) => b.fly || s.actor.x <= b.x - 64);
	}

	function settleLamps() {
		const settled = s.t - SETTLED_MS;
		for (let p = 0; p < s.lamps.length; p++)
			if (s.lamps[p] !== null && (s.litAt[p] ?? settled) > settled)
				s.litAt[p] = settled;
	}

	function nextStretch() {
		s.lap += 1;
		s.lamps.fill(null);
		s.litAt.fill(-1e9);
		s.birds = perched();
		if (s.hop) s.hop.from = 0;
		placeActor(0);
		s.cam = aimOf();
	}

	function begin(round: Round) {
		if (s.mode !== 'home') return;
		s.mode = 'play';
		s.round = round;
		if (s.reduced) s.stage = 0;
		else s.dusk = { age: 0 };
	}

	function enqueue(bits: number) {
		const hops = Math.min(bits, ROUND_BITS - s.bits);
		if (hops <= 0) return;
		s.hopMs = hopMsOf(s.round, bits);
		s.lights = 0;
		for (let i = 0; i < hops; i++) s.queue.push(i);
	}

	function answer(bits: number): number {
		if (!isBits(bits)) return 0;
		if (s.mode === 'home') return 0;
		if (s.dusk && s.pending === null) {
			s.pending = bits;
			const hops = Math.min(bits, ROUND_BITS - s.bits);
			return hops > 0
				? Math.max(0, NIGHT_MS - s.dusk.age) + hopMsOf(s.round, bits)
				: 0;
		}
		if (running()) finish();
		enqueue(bits);
		return s.queue.length > 0 ? s.hopMs : 0;
	}

	function endNight() {
		s.dusk = null;
		s.stage = 0;
		if (s.pending !== null) {
			const p = s.pending;
			s.pending = null;
			enqueue(p);
		}
	}

	function land(level: number, quiet: boolean): void {
		s.bits += 1;
		s.lights += 1;
		s.pole = poleOf(meta, s.bits);
		if (lapOf(meta, s.bits) > s.lap) nextStretch();
		s.lamps[s.pole] = level;
		s.litAt[s.pole] = quiet ? s.t - SETTLED_MS : s.t;
		if (quiet) return;
		if (s.reduced) {
			s.stage = stageOf(s.bits);
			return;
		}
		const lx = poleX(meta, s.pole) + meta.lantern.dx;
		const ly = poles.arm + meta.lantern.dy;
		for (let k = 0; k < 14; k++) {
			const a = hash(k, s.pole, 5) * Math.PI * 2;
			const sp = 0.03 + 0.07 * hash(k, s.pole, 6);
			s.sparks.push({
				x: lx,
				y: ly,
				vx: Math.cos(a) * sp,
				vy: Math.sin(a) * sp - 0.03,
				life: 260 + 260 * hash(k, s.pole, 7),
				age: 0,
				c: (k % 3 ? lantern.level[level] : lantern.core[level]) ?? 0,
			});
		}
		const d = stageOf(s.bits);
		if (d > s.stage && !(s.bloom && s.bloom.to >= d))
			s.bloom = { wx: lx, wy: ly, age: 0, to: d, from: s.stage };
	}

	function finish(): number {
		if (s.dusk) endNight();
		const levels = s.hop ? [s.hop.level, ...s.queue] : [...s.queue];
		s.hop = null;
		s.queue = [];
		s.iris = null;
		for (const level of levels) land(level, true);
		s.settle = null;
		s.bloom = null;
		if (s.mode === 'play') s.stage = stageOf(s.bits);
		s.actor = { x: seatX(s.pole), y: seatY, pose: actor.idle(s.t) };
		settleLamps();
		dropPassedBirds();
		if (s.reduced) s.cam = aimOf();
		return levels.length;
	}

	function restore(round: Round, results: readonly number[]) {
		Object.assign(s, fresh(s.t, s.reduced));
		s.mode = 'play';
		s.round = round;
		for (const r of results) {
			const n = Math.min(isBits(r) ? r : 0, ROUND_BITS - s.bits);
			for (let i = 0; i < n; i++) {
				s.bits += 1;
				if (lapOf(meta, s.bits) > s.lap) {
					s.lap = lapOf(meta, s.bits);
					s.lamps.fill(null);
				}
				s.lamps[poleOf(meta, s.bits)] = i;
			}
		}
		s.pole = poleOf(meta, s.bits);
		s.stage = stageOf(s.bits);
		for (let p = 0; p < s.lamps.length; p++)
			s.litAt[p] = s.lamps[p] === null ? -1e9 : s.t - SETTLED_MS;
		s.actor = { x: seatX(s.pole), y: seatY, pose: actor.idle(s.t) };
		dropPassedBirds();
		s.cam = aimOf();
	}

	function setView(w: number, h: number) {
		if (!(Number.isFinite(w) && w > 0 && Number.isFinite(h) && h > 0)) return;
		vw = w;
		if (s.reduced) s.cam = aimOf();
	}

	function setReduced(on: boolean) {
		if (s.reduced === on) return;
		s.reduced = on;
		if (on) {
			if (s.dusk) endNight();
			if (s.bloom) {
				s.stage = stageOf(s.bits);
				s.bloom = null;
			}
			s.iris = null;
			s.settle = null;
			s.sparks = [];
			s.birds = s.birds.filter((b) => !b.fly);
		} else if (s.hop && crossesStretch()) {
			s.iris = { u: s.hop.u };
			if (s.hop.u >= 0.5 && s.lap === lapOf(meta, s.bits)) nextStretch();
		}
		placeActor(0);
		if (on) {
			dropPassedBirds();
			s.cam = aimOf();
		}
	}

	function advanceClock(dt: number) {
		s.t += dt;
		if (s.mode === 'home') s.homeT += dt;
	}

	function advanceNight(dt: number) {
		if (!s.dusk) return;
		s.dusk.age += dt;
		if (s.dusk.age >= NIGHT_MS) endNight();
	}

	function advanceHops(dt: number): number {
		const before = s.lights;
		let left = dt;
		while (left > 0) {
			if (!s.hop && s.queue.length) {
				s.hop = { from: s.pole, level: s.queue.shift() ?? 0, u: 0 };
				s.settle = null;
				if (!s.reduced && crossesStretch()) s.iris = { u: 0 };
			}
			if (!s.hop) break;
			const need = (1 - s.hop.u) * s.hopMs;
			const use = Math.min(left, need);
			s.hop.u += use / s.hopMs;
			left -= use;
			if (s.iris) {
				s.iris.u = Math.min(1, s.hop.u);
				if (s.hop.u >= 0.5 && s.lap === lapOf(meta, s.bits)) nextStretch();
			}
			if (s.hop.u >= 1 - 1e-9) {
				const level = s.hop.level;
				s.hop = null;
				s.iris = null;
				land(level, false);
				if (!s.queue.length && !s.reduced) s.settle = { v: 0 };
			}
		}
		return s.lights - before;
	}

	function placeActor(dt: number) {
		if (s.hop && s.reduced) {
			s.actor = { x: seatX(s.hop.from), y: seatY, pose: actor.idle(s.t) };
		} else if (s.hop) {
			const h = actor.hop(s.hop.u);
			s.actor = {
				x: seatX(s.hop.from) + h.travel * poles.gap,
				y: seatY - h.lift * meta.arc,
				pose: h.pose,
			};
		} else if (s.settle) {
			s.settle.v += dt / SETTLE_MS;
			s.actor = {
				x: seatX(s.pole),
				y: seatY,
				pose: actor.settle(Math.min(1, s.settle.v)),
			};
			if (s.settle.v >= 1) s.settle = null;
		} else s.actor = { x: seatX(s.pole), y: seatY, pose: actor.idle(s.t) };
	}

	function moveCamera(dt: number) {
		const aim = aimOf();
		if (s.reduced) {
			s.cam = aim;
			return;
		}
		s.cam += (aim - s.cam) * (1 - Math.exp(-dt / 170));
		if (Math.abs(aim - s.cam) < 0.3) s.cam = aim;
	}

	function moveBirds(dt: number) {
		if (s.reduced) {
			dropPassedBirds();
			return;
		}
		for (const b of s.birds) {
			if (!b.fly && s.actor.x > b.x - 64 && (s.hop || s.queue.length)) {
				b.fly = true;
				b.vx = (hash(b.x, 1, 3) - 0.35) * 0.09;
				b.vy = -0.05 - 0.04 * hash(b.x, 2, 3);
			}
			if (b.fly) {
				b.x += b.vx * dt;
				b.y += b.vy * dt;
				b.vy -= 0.00002 * dt;
				b.wing = Math.floor(s.t / 90 + b.home) % 2;
			}
		}
	}

	function moveSparks(dt: number) {
		for (const k of s.sparks) {
			k.age += dt;
			k.x += k.vx * dt;
			k.y += k.vy * dt;
			k.vy += 0.00022 * dt;
		}
		s.sparks = s.sparks.filter((k) => k.age < k.life);
	}

	function spreadColour(dt: number) {
		if (!s.bloom) return;
		s.bloom.age += dt;
		if (s.bloom.age >= 900) {
			s.stage = s.bloom.to;
			s.bloom = null;
		}
	}

	function step(dt: number): number {
		if (!(dt > 0) || !Number.isFinite(s.t + dt)) return 0;
		if (dt > LONG_GAP_MS) {
			const landed = finish();
			advanceClock(dt);
			moveSparks(dt);
			s.birds = s.birds.filter((b) => !b.fly);
			placeActor(0);
			s.cam = aimOf();
			return landed;
		}
		advanceClock(dt);
		advanceNight(dt);
		const landed = advanceHops(dt);
		placeActor(dt);
		moveCamera(dt);
		moveBirds(dt);
		moveSparks(dt);
		spreadColour(dt);
		return landed;
	}

	return {
		s,
		home,
		begin,
		answer,
		step,
		running,
		finish,
		restore,
		setView,
		setReduced,
	};
}
