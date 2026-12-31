import type { Model } from './model.ts';

export interface LoopDeps {
	now(): number;
	request(tick: () => void): number;
	cancel(id: number): void;
}

export interface LoopParts {
	model: Model;
	draw: ((model: Model) => void) | null;
	onLand(lit: number): void;
	onFrame?(workMs: number, gapMs: number): void;
	onDead?(): void;
}

export interface Loop {
	readonly running: boolean;
	start(): void;
	stop(): void;
}

function quietly(fn: () => void): void {
	try {
		fn();
	} catch {
		return;
	}
}

export function createLoop(deps: LoopDeps, parts: LoopParts): Loop {
	let running = false;
	let dead = false;
	let last: number | null = null;
	let previous: number | null = null;
	let pending: number | null = null;

	function tick() {
		pending = null;
		if (!running) return;
		const began = deps.now();
		const dt = began - (last ?? began);
		last = began;
		const gap = previous === null ? 0 : began - previous;
		previous = began;
		const { model } = parts;
		let landed: number;
		try {
			landed = model.step(dt);
		} catch {
			dead = true;
			stop();
			quietly(() => parts.onDead?.());
			return;
		}
		if (landed > 0) quietly(() => parts.onLand(model.s.lights));
		const draw = parts.draw;
		if (draw) {
			try {
				draw(model);
			} catch {
				if (parts.draw === draw) parts.draw = null;
			}
		}
		const work = deps.now() - began;
		quietly(() => parts.onFrame?.(work, gap));
		if (running && pending === null) pending = deps.request(tick);
	}

	function start() {
		if (running || dead) return;
		running = true;
		previous = null;
		if (last === null) last = deps.now();
		pending = deps.request(tick);
	}

	function stop() {
		if (!running) return;
		running = false;
		if (pending !== null) deps.cancel(pending);
		pending = null;
	}

	return {
		get running() {
			return running;
		},
		start,
		stop,
	};
}

export function guardedDraw(
	paint: (model: Model) => void,
	lost: () => boolean,
	show: (on: boolean) => void,
): (model: Model) => void {
	let shown = false;
	const set = (on: boolean) => {
		if (shown === on) return;
		shown = on;
		show(on);
	};
	return (model) => {
		if (lost()) {
			set(false);
			return;
		}
		try {
			paint(model);
		} catch (error) {
			set(false);
			throw error;
		}
		set(true);
	};
}
