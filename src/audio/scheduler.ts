import { TICKS_PER_STEP } from './score.ts';

const DEFAULT_LOOKAHEAD_S = 0.3;
/** Guards floor and ceil against float error when a time falls exactly on a tick. */
const EPS = 1e-9;

/** Length of one sixteenth note. */
export function stepSeconds(bpm: number): number {
	return 60 / bpm / 4;
}

function stepStart(step: number, bpm: number, swing: number): number {
	const s = stepSeconds(bpm);
	const late = step % 2 === 1 ? (swing - 0.5) * 2 * s : 0;
	return step * s + late;
}

/** Odd steps start late by (swing − 0.5)·2 steps; ticks inside a step are linear. */
export function tickToSeconds(
	tick: number,
	bpm: number,
	swing: number,
): number {
	const step = Math.floor(tick / TICKS_PER_STEP);
	const frac = (tick - step * TICKS_PER_STEP) / TICKS_PER_STEP;
	const from = stepStart(step, bpm, swing);
	if (frac === 0) return from;
	return from + frac * (stepStart(step + 1, bpm, swing) - from);
}

/** Half-open range of absolute ticks. */
export interface TickWindow {
	fromTick: number;
	toTick: number;
}

export interface SchedulerOptions {
	now(): number;
	bpm: number;
	loopTicks: number;
	lookaheadS?: number;
	onWindow(w: TickWindow, timeOfTick: (tick: number) => number): void;
}

/** From `tick` on, ticks last `tickS` and `tick` falls at `time`. */
interface Segment {
	tick: number;
	time: number;
	tickS: number;
	bpm: number;
}

/**
 * Hands out contiguous windows of ticks in straight time, each reaching up to
 * `lookaheadS` ahead of the clock. After a stall it skips what was missed rather
 * than scheduling anything in the past, and never hands out a tick twice.
 * A tempo change applies from the next tick not yet handed out, which keeps its time.
 */
export class Scheduler {
	private readonly opts: SchedulerOptions;
	private lookaheadS: number;
	private segments: Segment[];
	private nextTick = 0;
	private running = false;

	constructor(opts: SchedulerOptions) {
		this.opts = opts;
		this.lookaheadS = opts.lookaheadS ?? DEFAULT_LOOKAHEAD_S;
		this.segments = [segment(0, 0, opts.bpm)];
	}

	get bpm(): number {
		return this.last().bpm;
	}

	private last(): Segment {
		const s = this.segments.at(-1);
		if (!s) throw new Error('scheduler has no tempo');
		return s;
	}

	private segmentFor(test: (s: Segment) => boolean): Segment {
		for (let i = this.segments.length - 1; i > 0; i--) {
			const s = this.segments[i];
			if (s && test(s)) return s;
		}
		return this.segments[0] ?? this.last();
	}

	readonly timeOfTick = (tick: number): number => {
		const s = this.segmentFor((s) => s.tick <= tick);
		return s.time + (tick - s.tick) * s.tickS;
	};

	/** The (fractional) tick that falls at `time`. */
	tickAt(time: number): number {
		const s = this.segmentFor((s) => s.time <= time);
		return s.tick + (time - s.time) / s.tickS;
	}

	bpmAt(tick: number): number {
		return this.segmentFor((s) => s.tick <= tick).bpm;
	}

	start(atTime: number, fromTick = 0): void {
		this.segments = [segment(fromTick, atTime, this.bpm)];
		this.nextTick = fromTick;
		this.running = true;
	}

	setBpm(bpm: number): void {
		const at = this.nextTick;
		const next = segment(at, this.timeOfTick(at), bpm);
		this.segments = this.segments.filter((s) => s.tick < at);
		this.segments.push(next);
	}

	stop(): void {
		this.running = false;
	}

	setLookahead(seconds: number): void {
		this.lookaheadS = seconds;
		this.pump();
	}

	/** Call every 25 ms; safe to call late. */
	pump(): void {
		if (!this.running) return;
		const now = this.opts.now();
		while ((this.segments[1]?.time ?? Number.POSITIVE_INFINITY) <= now)
			this.segments.shift();
		if (this.timeOfTick(this.nextTick) < now) {
			this.nextTick = Math.ceil(this.tickAt(now) - EPS);
		}
		const toTick = Math.floor(this.tickAt(now + this.lookaheadS) + EPS);
		if (toTick <= this.nextTick) return;
		const w = { fromTick: this.nextTick, toTick };
		this.nextTick = toTick;
		this.opts.onWindow(w, this.timeOfTick);
	}
}

function segment(tick: number, time: number, bpm: number): Segment {
	return { tick, time, tickS: stepSeconds(bpm) / TICKS_PER_STEP, bpm };
}
