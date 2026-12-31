import { createFrameBuilder, type FrameBuilder } from './frame.ts';
import type { Renderer } from './gl/renderer.ts';
import { createLoop, guardedDraw, type LoopParts } from './loop.ts';
import { clamp } from './math.ts';
import type { Model } from './model.ts';
import type { SceneTheme, World } from './place.ts';
import { POLE_AT, type View } from './view.ts';
import { createWatch } from './watch.ts';

export interface SceneEnv {
	now(): number;
	request(tick: () => void): number;
	cancel(id: number): void;
	view(): View;
	hidden(): boolean;
	onResize(fn: () => void): () => void;
	onVisibility(fn: () => void): () => void;
	fit(view: View): void;
	show(on: boolean): void;
	canDraw(): boolean;
	load(): Promise<World | null>;
	renderer(world: World): Renderer | null;
}

export interface SceneCalls {
	onLand(lit: number): void;
	onDrawing(drawing: boolean): void;
	onFrame(workMs: number, gapMs: number): void;
}

export interface SceneMount {
	focus(poleAt: number, above: number): void;
	unmount(): void;
}

const FADE_MS = 500;
const FULL_FADE = 256;

const sameView = (a: View, b: View): boolean =>
	a.k === b.k && a.vw === b.vw && a.vh === b.vh;

export function mountScene(
	env: SceneEnv,
	model: Model,
	scene: SceneTheme,
	calls: SceneCalls,
): SceneMount {
	let alive = true;
	let showing = false;
	let renderer: Renderer | null = null;
	let builder: FrameBuilder | null = null;
	let aim: [poleAt: number, above: number] = [POLE_AT, 0];
	let view = env.view();
	env.fit(view);
	model.setView(view.vw, view.vh);

	let said: boolean | null = null;
	const tell = (on: boolean) => {
		if (said === on) return;
		said = on;
		calls.onDrawing(on);
	};

	const hide = () => {
		env.show(false);
		showing = false;
		tell(false);
	};

	const watch = createWatch();
	let gaveUp = false;
	const giveUp = () => {
		gaveUp = true;
		parts.draw = null;
		builder = null;
		const old = renderer;
		renderer = null;
		try {
			old?.dispose();
		} finally {
			hide();
		}
	};

	const parts: LoopParts = {
		model,
		draw: null,
		onLand: (lit) => calls.onLand(lit),
		onFrame: (work, gap) => {
			calls.onFrame(work, gap);
			if (renderer && watch.frame(gap)) giveUp();
		},
		onDead: () => {
			parts.draw = null;
			hide();
			try {
				model.finish();
			} finally {
				calls.onLand(model.s.lights);
			}
		},
	};
	const loop = createLoop(env, parts);

	const offVisibility = env.onVisibility(() => {
		if (env.hidden()) loop.stop();
		else loop.start();
	});
	const offResize = env.onResize(() => {
		const next = env.view();
		env.fit(next);
		if (sameView(next, view)) return;
		view = next;
		model.setView(view.vw, view.vh);
		builder?.resize(view.vw, view.vh);
		renderer?.resize(view.vw, view.vh);
	});
	if (!env.hidden()) loop.start();

	const install = (world: World | null) => {
		if (!alive || gaveUp) return;
		if (!world) {
			tell(false);
			return;
		}
		try {
			const made = env.renderer(world);
			if (!made) {
				tell(false);
				return;
			}
			renderer = made;
			const built = createFrameBuilder(world, scene, view.vw, view.vh);
			built.focus(aim[0], aim[1]);
			builder = built;
			let since: number | null = null;
			const paint = (m: Model) => {
				since ??= m.s.t;
				const fade = m.s.reduced
					? FULL_FADE
					: clamp(
							Math.round((FULL_FADE * (m.s.t - since)) / FADE_MS),
							0,
							FULL_FADE,
						);
				made.draw(built.build(m, fade));
			};
			const show = (on: boolean) => {
				showing = on;
				env.show(on);
				tell(on);
			};
			const guarded = guardedDraw(paint, () => made.lost, show);
			parts.draw = (m) => {
				try {
					guarded(m);
				} catch (error) {
					tell(false);
					throw error;
				}
			};
		} catch {
			parts.draw = null;
			builder = null;
			renderer?.dispose();
			renderer = null;
			tell(false);
		}
	};
	if (env.canDraw()) void env.load().then(install, () => install(null));
	else tell(false);

	return {
		focus(poleAt, above) {
			aim = [poleAt, above];
			builder?.focus(poleAt, above);
		},
		unmount() {
			if (!alive) return;
			alive = false;
			loop.stop();
			parts.draw = null;
			offVisibility();
			offResize();
			builder = null;
			if (renderer) {
				renderer.dispose();
				renderer = null;
			}
			if (showing) hide();
		},
	};
}
