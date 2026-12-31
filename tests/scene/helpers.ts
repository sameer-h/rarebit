import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { SceneCalls, SceneEnv } from '../../src/scene/canvas.ts';
import type { Renderer } from '../../src/scene/gl/renderer.ts';
import { makeLayer } from '../../src/scene/layer.ts';
import type { Lamps } from '../../src/scene/lights.ts';
import { createModel, type Model } from '../../src/scene/model.ts';
import type { Moving } from '../../src/scene/overlay.ts';
import {
	type PlaceData,
	poleX,
	type World,
	worldOf,
} from '../../src/scene/place.ts';
import type { View } from '../../src/scene/view.ts';
import { fieldsMeta } from '../../themes/rarebit/places/fields/meta.ts';
import {
	type Painted,
	paintFields,
} from '../../themes/rarebit/places/fields/paint.ts';
import { fieldsPalette } from '../../themes/rarebit/places/fields/palette.ts';
import { rabbit } from '../../themes/rarebit/rabbit/index.ts';
import { type BuiltPlace, packPlace } from '../../tools/scene/build.ts';
import { type BuiltPalette, buildPalette } from '../../tools/scene/palette.ts';
import { buildPlans } from '../../tools/scene/plans.ts';
import { parsePalette } from '../../tools/theme/pal.ts';

export function walk(
	dirs: string[],
	ext: RegExp,
): [file: string, text: string][] {
	const out: [string, string][] = [];
	const visit = (dir: string) => {
		if (!existsSync(dir)) return;
		for (const entry of readdirSync(dir, { withFileTypes: true })) {
			const path = join(dir, entry.name);
			if (entry.isDirectory()) visit(path);
			else if (ext.test(entry.name))
				out.push([path, readFileSync(path, 'utf8')]);
		}
	};
	for (const dir of dirs) visit(dir);
	return out;
}

let palette: BuiltPalette | undefined;

export function testPalette(): BuiltPalette {
	palette ??= buildPalette(
		parsePalette(readFileSync('themes/rarebit/palette.pal', 'utf8')).slots,
		fieldsPalette,
	);
	return palette;
}

let painted: Painted | undefined;

export function testPainted(): Painted {
	painted ??= paintFields(testPalette());
	return painted;
}

let built: BuiltPlace | undefined;

export function testBuilt(): BuiltPlace {
	built ??= {
		palette: testPalette(),
		painted: testPainted(),
		plans: buildPlans(testPalette(), testPainted().layers, fieldsMeta.night),
	};
	return built;
}

let packed: PlaceData | undefined;

export function testWorld(): World {
	const b = testBuilt();
	packed ??= packPlace(b).data;
	return worldOf(fieldsMeta, packed, {
		layers: b.painted.layers,
		lights: makeLayer(fieldsMeta.size.near.w, fieldsMeta.size.near.h),
	});
}

export function testMoving(
	cam: number,
	t: number,
	u: number,
	pole: number,
): Moving {
	const { poles, seat, arc, birds } = fieldsMeta;
	const h = rabbit.hop(u);
	const px = poleX(fieldsMeta, pole);
	return {
		cam,
		t,
		actor: {
			x: px + seat.dx + h.travel * poles.gap,
			y: poles.top + seat.dy - h.lift * arc,
			pose: h.pose,
		},
		birds: birds.map(([x, y, p]) => ({
			x,
			y,
			fly: p === 2 || p === 3,
			wing: p === 3 ? 1 : 0,
		})),
		sparks: [
			{ x: px + 20, y: 190, c: 8 },
			{ x: px + 31.4, y: 201.7, c: 224 },
		],
	};
}

export const LIT: Lamps = Array.from({ length: 17 }, (_, pole) =>
	pole >= 2 && pole <= 11 ? (pole - 2) % 8 : null,
);

export const DARK: Lamps = Array.from({ length: 17 }, () => null);

export function stepUntil(
	model: Model,
	done: () => boolean,
	limitMs = 20_000,
): number {
	let steps = 0;
	while (!done()) {
		if (steps >= limitMs)
			assert.fail(`still waiting after the limit of ${limitMs} ms`);
		model.step(1);
		steps += 1;
	}
	return steps;
}

export function testModel(): Model {
	const model = createModel({
		meta: fieldsMeta,
		actor: rabbit,
		lantern: testWorld().lantern,
		vw: 640,
		vh: 422,
	});
	model.home();
	return model;
}

export interface FakeRenderer extends Renderer {
	lost: boolean;
	fail: boolean;
	draws: number;
	resizes: [number, number][];
	disposed: number;
}

function fakeRenderer(): FakeRenderer {
	const r: FakeRenderer = {
		lost: false,
		fail: false,
		draws: 0,
		resizes: [],
		disposed: 0,
		resize: (vw, vh) => {
			r.resizes.push([vw, vh]);
		},
		draw: () => {
			if (r.fail) throw new Error('cannot draw');
			r.draws += 1;
		},
		read: () => {},
		dispose: () => {
			r.disposed += 1;
		},
	};
	return r;
}

export function fakeEnv(over: Partial<SceneEnv> = {}) {
	let now = 0;
	let next: (() => void) | null = null;
	let asked = 0;
	let view: View = { k: 2, vw: 640, vh: 360 };
	let hidden = false;
	let loads = 0;
	let resolve: ((world: World | null) => void) | null = null;
	let loading: Promise<World | null> | null = null;
	const resizers = new Set<() => void>();
	const watchers = new Set<() => void>();
	const shows: boolean[] = [];
	const fits: View[] = [];
	const renderers: FakeRenderer[] = [];
	const env: SceneEnv = {
		now: () => now,
		request: (tick) => {
			next = tick;
			asked += 1;
			return asked;
		},
		cancel: () => {
			next = null;
		},
		view: () => view,
		hidden: () => hidden,
		onResize: (fn) => {
			resizers.add(fn);
			return () => resizers.delete(fn);
		},
		onVisibility: (fn) => {
			watchers.add(fn);
			return () => watchers.delete(fn);
		},
		fit: (v) => {
			fits.push(v);
		},
		show: (on) => {
			shows.push(on);
		},
		canDraw: () => true,
		load: () => {
			loads += 1;
			loading = new Promise((done) => {
				resolve = done;
			});
			return loading;
		},
		renderer: () => {
			const r = fakeRenderer();
			renderers.push(r);
			return r;
		},
		...over,
	};
	return {
		env,
		shows,
		fits,
		renderers,
		loads: () => loads,
		tick: (ms: number) => {
			now += ms;
			const tick = next;
			next = null;
			tick?.();
		},
		pending: () => next !== null,
		resize: (v: View) => {
			view = v;
			for (const fn of [...resizers]) fn();
		},
		hide: (on: boolean) => {
			hidden = on;
			for (const fn of [...watchers]) fn();
		},
		arrive: async (world: World | null) => {
			const done = resolve;
			const waiting = loading;
			resolve = null;
			loading = null;
			if (!done || !waiting) return;
			done(world);
			await waiting;
		},
	};
}

export function recordCalls() {
	const lands: number[] = [];
	const drawing: boolean[] = [];
	const frames: [number, number][] = [];
	const calls: SceneCalls & {
		lands: number[];
		drawing: boolean[];
		frames: [number, number][];
	} = {
		lands,
		drawing,
		frames,
		onLand: (lit) => {
			lands.push(lit);
		},
		onDrawing: (on) => {
			drawing.push(on);
		},
		onFrame: (work, gap) => {
			frames.push([work, gap]);
		},
	};
	return calls;
}
