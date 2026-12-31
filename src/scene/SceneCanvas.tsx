import {
	type ReactNode,
	type Ref,
	useEffect,
	useImperativeHandle,
	useRef,
	useState,
} from 'react';
import type { Round } from '../core/types.ts';
import { mountScene, type SceneEnv, type SceneMount } from './canvas.ts';
import { createRenderer, type Renderer } from './gl/renderer.ts';
import { loadPlace } from './load.ts';
import { createModel, type Model } from './model.ts';
import { type SceneTheme, type World, worldOf } from './place.ts';
import { POLE_AT, type View, viewOf } from './view.ts';
import './scene.css';

export interface SceneHandle {
	home(): void;
	begin(round: Round): void;
	restore(round: Round, results: readonly number[]): void;
	answer(bits: number): number;
	finish(): number;
	running(): boolean;
}

export interface SceneProps {
	scene: SceneTheme;
	ref?: Ref<SceneHandle>;
	onLand?: (lit: number) => void;
	onDrawing?: (drawing: boolean) => void;
	onFrame?: (workMs: number, gapMs: number) => void;
	reduced?: boolean;
	focusX?: number;
	poleAt?: number;
	above?: number;
	frames?: 'screen' | 'timer';
}

const REDUCED_QUERY = '(prefers-reduced-motion: reduce)';

export function windowView(): View {
	const dpr = window.devicePixelRatio || 1;
	return viewOf(window.innerWidth * dpr, window.innerHeight * dpr);
}

function fitCanvas(canvas: HTMLCanvasElement, view: View) {
	const dpr = window.devicePixelRatio || 1;
	if (canvas.width !== view.vw) canvas.width = view.vw;
	if (canvas.height !== view.vh) canvas.height = view.vh;
	canvas.style.width = `${(view.vw * view.k) / dpr}px`;
	canvas.style.height = `${(view.vh * view.k) / dpr}px`;
}

function makeModel(scene: SceneTheme, focusX: number | undefined): Model {
	const view = windowView();
	const model = createModel({
		meta: scene.place.meta,
		actor: scene.actor,
		lantern: scene.place.data.lantern,
		vw: view.vw,
		vh: view.vh,
		focusX,
	});
	model.home();
	return model;
}

function canDraw(): boolean {
	return (
		typeof DecompressionStream !== 'undefined' &&
		typeof WebGL2RenderingContext !== 'undefined'
	);
}

function onWindowResize(fn: () => void): () => void {
	let query: MediaQueryList | null = null;
	const onScale = () => {
		watchScale();
		fn();
	};
	const watchScale = () => {
		query?.removeEventListener('change', onScale);
		query =
			typeof window.matchMedia === 'function'
				? window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`)
				: null;
		query?.addEventListener('change', onScale);
	};
	watchScale();
	window.addEventListener('resize', fn);
	return () => {
		window.removeEventListener('resize', fn);
		query?.removeEventListener('change', onScale);
		query = null;
	};
}

function onVisibilityChange(fn: () => void): () => void {
	document.addEventListener('visibilitychange', fn);
	return () => document.removeEventListener('visibilitychange', fn);
}

async function loadWorld(scene: SceneTheme): Promise<World | null> {
	const { meta, data, url } = scene.place;
	try {
		const pixels = await loadPlace(meta, data, url);
		return pixels ? worldOf(meta, data, pixels) : null;
	} catch {
		return null;
	}
}

function pageEnv(
	canvas: HTMLCanvasElement,
	scene: SceneTheme,
	frames: 'screen' | 'timer',
): SceneEnv {
	const timed = frames === 'timer';
	return {
		now: () => performance.now(),
		request: (tick) =>
			timed ? window.setTimeout(tick, 16) : window.requestAnimationFrame(tick),
		cancel: (id) =>
			timed ? window.clearTimeout(id) : window.cancelAnimationFrame(id),
		view: windowView,
		hidden: () => document.hidden,
		onResize: onWindowResize,
		onVisibility: onVisibilityChange,
		fit: (view) => fitCanvas(canvas, view),
		show: (on) => {
			canvas.hidden = !on;
		},
		canDraw,
		load: () => loadWorld(scene),
		renderer: (world) => startRenderer(canvas, world),
	};
}

function startRenderer(
	canvas: HTMLCanvasElement,
	world: World,
): Renderer | null {
	try {
		return createRenderer(canvas, world);
	} catch {
		return null;
	}
}

export function SceneCanvas(props: SceneProps): ReactNode {
	const latest = useRef(props);
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const mountRef = useRef<SceneMount | null>(null);

	const [model] = useState(() => makeModel(props.scene, props.focusX));

	useEffect(() => {
		latest.current = props;
	});

	useImperativeHandle(
		props.ref,
		() => ({
			home: () => model.home(),
			begin: (round) => model.begin(round),
			restore: (round, results) => model.restore(round, results),
			answer: (bits) => model.answer(bits),
			finish: () => model.finish(),
			running: () => model.running(),
		}),
		[model],
	);

	useEffect(() => {
		const canvas = canvasRef.current;
		if (!canvas) return;
		const { scene, poleAt, above, frames } = latest.current;
		const mount = mountScene(
			pageEnv(canvas, scene, frames ?? 'screen'),
			model,
			scene,
			{
				onLand: (lit) => latest.current.onLand?.(lit),
				onDrawing: (on) => latest.current.onDrawing?.(on),
				onFrame: (work, gap) => latest.current.onFrame?.(work, gap),
			},
		);
		mount.focus(poleAt ?? POLE_AT, above ?? 0);
		mountRef.current = mount;
		return () => {
			mountRef.current = null;
			mount.unmount();
		};
	}, [model]);

	const { reduced } = props;
	useEffect(() => {
		if (reduced !== undefined) {
			model.setReduced(reduced);
			return;
		}
		if (typeof window.matchMedia !== 'function') return;
		const query = window.matchMedia(REDUCED_QUERY);
		const follow = () => model.setReduced(query.matches);
		follow();
		query.addEventListener('change', follow);
		return () => query.removeEventListener('change', follow);
	}, [model, reduced]);

	const { poleAt, above } = props;
	useEffect(() => {
		mountRef.current?.focus(poleAt ?? POLE_AT, above ?? 0);
	}, [poleAt, above]);

	return (
		// biome-ignore lint/a11y/noAriaHiddenOnFocusable: a canvas with no tabIndex never takes focus
		<canvas ref={canvasRef} className="scene" aria-hidden="true" hidden />
	);
}
