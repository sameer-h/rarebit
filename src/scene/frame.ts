import { cyclePalette } from './cycle.ts';
import { type Circle, FLAT, FULL, lookOf } from './depth.ts';
import { bakeLights, lampSpan } from './lights.ts';
import { glowOf, type Model } from './model.ts';
import { drawOverlay, type Moving } from './overlay.ts';
import type { SceneTheme, World } from './place.ts';
import { drawTitle } from './title.ts';
import { offsetsOf, POLE_AT, type Viewport, viewportOf } from './view.ts';

export interface FrameData {
	vw: number;
	vh: number;
	offsets: Int32Array;
	palette: Uint8Array;
	overlay: Uint8Array;
	outside: number;
	circle: Circle | null;
	fade: number;
	lightsDirty: [x0: number, x1: number] | null;
}

export interface FrameBuilder {
	readonly vp: Viewport;
	build(model: Model, fade?: number): FrameData;
	resize(vw: number, vh: number): void;
	focus(poleAt: number, above: number): void;
}

export function createFrameBuilder(
	w: World,
	theme: Pick<SceneTheme, 'actor' | 'title'>,
	vw: number,
	vh: number,
): FrameBuilder {
	const meta = w.meta;
	const poles = meta.poles.count;
	const spans = Array.from({ length: poles }, (_, p) => lampSpan(meta, p));
	let poleAt = POLE_AT;
	let above = 0;
	let vp = viewportOf(meta, vw, vh, poleAt, above);
	const writtenLevel = new Int16Array(poles);
	const writtenGlow = new Float64Array(poles);
	let writtenLap = -1;
	let stale = true;
	let current: Model | null = null;
	const glow = (pole: number) => (current ? glowOf(current.s, pole) : 0);
	const dirty: [number, number] = [0, 0];
	const circle: Circle = { x: 0, y: 0, r4: 0, inside: FULL };
	const moving: Moving = { cam: 0, t: 0, actor: null, birds: [], sparks: [] };
	const frame: FrameData = {
		vw,
		vh,
		offsets: new Int32Array(16),
		palette: new Uint8Array(256 * 4),
		overlay: new Uint8Array(vw * vh),
		outside: FULL,
		circle: null,
		fade: 256,
		lightsDirty: null,
	};
	const put = (x: number, y: number, idx: number) => {
		frame.overlay[y * frame.vw + x] = idx;
	};

	function bakeAll(model: Model) {
		const lamps = model.s.lamps;
		bakeLights(w, lamps, glow, 0, w.lights.w);
		for (let p = 0; p < poles; p++) {
			const level = lamps[p] ?? null;
			writtenLevel[p] = level ?? -1;
			writtenGlow[p] = level === null ? 0 : glowOf(model.s, p);
		}
		writtenLap = model.s.lap;
		stale = false;
		dirty[0] = 0;
		dirty[1] = w.lights.w;
		return dirty;
	}

	function updateLights(model: Model, cam: number): FrameData['lightsDirty'] {
		if (writtenLap !== model.s.lap || stale) return bakeAll(model);
		const lamps = model.s.lamps;
		let from = Infinity;
		let to = -Infinity;
		for (let p = 0; p < poles; p++) {
			const span = spans[p];
			if (!span) continue;
			const [x0, x1] = span;
			if (x1 <= cam || x0 >= cam + vp.vw) continue;
			const level = lamps[p] ?? null;
			const g = level === null ? 0 : glowOf(model.s, p);
			if ((level ?? -1) === writtenLevel[p] && g === writtenGlow[p]) continue;
			bakeLights(w, lamps, glow, x0, x1);
			writtenLevel[p] = level ?? -1;
			writtenGlow[p] = g;
			if (x0 < from) from = x0;
			if (x1 > to) to = x1;
		}
		if (from > to) return null;
		dirty[0] = from;
		dirty[1] = to;
		return dirty;
	}

	function setCircle(x: number, y: number, radius: number, inside: number) {
		circle.x = x;
		circle.y = y;
		circle.r4 = Math.round(4 * radius);
		circle.inside = inside;
		return circle;
	}

	function look(model: Model, cam: number) {
		const s = model.s;
		const diag = Math.hypot(vp.vw, vp.vh);
		const actorX = Math.round(s.actor.x + 8) - cam;
		const actorY = Math.round(s.actor.y - 12) - vp.vy;
		if (s.mode === 'home') {
			frame.outside = FULL;
			frame.circle = null;
		} else if (s.dusk) {
			const k = s.dusk.age / 1000;
			frame.outside = lookOf(s.round, 0);
			frame.circle = setCircle(
				actorX,
				actorY,
				(1 - k) ** 2.2 * diag * 1.2 - 12,
				FULL,
			);
		} else if (s.bloom) {
			const k = s.bloom.age / 900;
			frame.outside = lookOf(s.round, s.bloom.from);
			frame.circle = setCircle(
				s.bloom.wx - cam,
				s.bloom.wy - vp.vy,
				(k * k * 0.75 + k * 0.25) * diag * 1.25 + 4,
				lookOf(s.round, s.bloom.to),
			);
		} else if (s.iris) {
			frame.outside = FLAT;
			frame.circle = setCircle(
				actorX,
				actorY,
				Math.abs(1 - 2 * s.iris.u) ** 1.5 * diag * 1.2,
				lookOf(s.round, s.stage),
			);
		} else {
			frame.outside = lookOf(s.round, s.stage);
			frame.circle = null;
		}
	}

	function build(model: Model, fade = 256): FrameData {
		const s = model.s;
		const cam = Math.round(s.cam);
		current = model;
		offsetsOf(meta, vp, cam, s.t, frame.offsets);
		cyclePalette(w.palette, s.t, frame.palette);
		frame.lightsDirty = updateLights(model, cam);
		moving.cam = cam;
		moving.t = s.t;
		moving.actor = s.actor;
		moving.birds = s.birds;
		moving.sparks = s.sparks;
		drawOverlay(w, theme.actor, vp, frame.offsets, moving, frame.overlay);
		if (s.mode === 'home' || s.dusk)
			drawTitle(
				theme.title,
				w,
				vp,
				s.homeT,
				s.t,
				s.dusk ? s.dusk.age / 1000 : 0,
				s.reduced,
				put,
			);
		look(model, cam);
		frame.fade = fade;
		current = null;
		return frame;
	}

	function resize(nw: number, nh: number) {
		vp = viewportOf(meta, nw, nh, poleAt, above);
		frame.vw = nw;
		frame.vh = nh;
		if (frame.overlay.length !== nw * nh)
			frame.overlay = new Uint8Array(nw * nh);
		stale = true;
	}

	function focus(at: number, up: number) {
		poleAt = at;
		above = up;
		vp = viewportOf(meta, vp.vw, vp.vh, poleAt, above);
	}

	return {
		get vp() {
			return vp;
		},
		build,
		resize,
		focus,
	};
}
