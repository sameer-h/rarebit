import {
	buildMix,
	FULL_LEVELS,
	type Levels,
	type Mix,
	scheduleReward,
	scheduleWindow,
} from './render.ts';
import { MUSIC_OFF_STEP_MS, rewardRun, rewardRunMusicOff } from './reward.ts';
import { Scheduler, stepSeconds, tickToSeconds } from './scheduler.ts';
import type { Expanded, Tune, Voice } from './score.ts';
import { expandTune, TICKS_PER_STEP } from './score.ts';
import type { PresetSet } from './voices.ts';

export interface RewardTiming {
	every: 1 | 2 | 3;
	afterS: number;
}

export interface EngineTimers {
	setInterval(fn: () => void, ms: number): unknown;
	clearInterval(id: unknown): void;
	setTimeout(fn: () => void, ms: number): unknown;
}

const browserTimers: EngineTimers = {
	setInterval: (fn, ms) => globalThis.setInterval(fn, ms),
	clearInterval: (id) =>
		globalThis.clearInterval(id as ReturnType<typeof setInterval>),
	setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
};

export const BPM_MIN = 92;
export const BPM_MAX = 124;
const PUMP_MS = 25;
/** Music starts this far ahead of the clock, so its first notes are not late. */
const START_LEAD_S = 0.05;
/** The earliest a reward note may start after the button press. */
const REWARD_LEAD_S = 0.03;
const STOP_FADE_S = 0.02;
const LEVEL_GLIDE_S = 0.02;
const RELEASE_AFTER_MS = 250;
const STEPS_PER_BAR = 16;
const STEPS_PER_BEAT = 4;
const EPS = 1e-9;

interface Session {
	sched: Scheduler;
	mix: Mix;
	gate: GainNode;
	timer: unknown;
	startTick: number;
}

export interface Position {
	bar: number;
	beat: number;
	chord: string;
}

/**
 * Plays the tune live. Each play builds its own mix behind a gate, so stopping
 * fades out everything already scheduled. The context is made only by unlock().
 */
export class AudioEngine {
	private readonly createContext: () => AudioContext;
	private readonly tune: Tune;
	private readonly presets: Record<string, PresetSet>;
	private readonly timers: EngineTimers;
	private readonly expanded: Expanded;
	private readonly loopTicks: number;
	/** Made by the first unlock and kept; `ctx` is set once it has resumed. */
	private made: AudioContext | null = null;
	private ctx: AudioContext | null = null;
	private unlocking: Promise<void> | null = null;
	private preset: PresetSet;
	private tempo: number;
	private readonly muted = new Set<Voice>();
	private wantPlay = false;
	private hidden = false;
	private aheadS = 0.3;
	private session: Session | null = null;
	/** Where the music restarts when the tab is shown again. */
	private resumeTick = 0;
	private idleMix: Mix | null = null;
	private level: Levels = FULL_LEVELS;

	constructor(
		createContext: () => AudioContext,
		tune: Tune,
		presets: Record<string, PresetSet>,
		start: string,
		timers: EngineTimers = browserTimers,
	) {
		this.createContext = createContext;
		this.tune = tune;
		this.presets = presets;
		this.timers = timers;
		this.expanded = expandTune(tune);
		this.loopTicks = this.expanded.totalSteps * TICKS_PER_STEP;
		const first = presets[start];
		if (!first) throw new Error(`no preset named "${start}"`);
		this.preset = first;
		this.tempo = clampBpm(tune.bpm);
	}

	get unlocked(): boolean {
		return this.ctx !== null;
	}

	get playing(): boolean {
		return this.wantPlay;
	}

	get bpm(): number {
		return this.tempo;
	}

	get levels(): Levels {
		return this.level;
	}

	/** The audio clock, for drawing in time with what is heard. */
	get time(): number {
		return this.ctx?.currentTime ?? 0;
	}

	/** Rejects if the context will not resume; calling it again retries. */
	unlock(): Promise<void> {
		if (this.ctx) return Promise.resolve();
		if (!this.unlocking) {
			this.made ??= this.createContext();
			const made = this.made;
			const resumed =
				made.state === 'running' ? Promise.resolve() : made.resume();
			this.unlocking = resumed.then(
				() => {
					this.ctx = made;
				},
				(err: unknown) => {
					this.unlocking = null;
					throw err;
				},
			);
		} else this.made?.resume().catch(() => {});
		return this.unlocking;
	}

	/** Called from gestures: iOS can leave the context suspended or interrupted. */
	private wake(ctx: AudioContext): void {
		if (ctx.state !== 'running' && !this.hidden) ctx.resume().catch(() => {});
	}

	play(): void {
		if (!this.ctx || this.wantPlay) return;
		this.wake(this.ctx);
		this.wantPlay = true;
		this.resumeTick = 0;
		if (!this.hidden) this.startSession(0);
	}

	stop(): void {
		if (!this.wantPlay) return;
		this.wantPlay = false;
		this.endSession();
	}

	setPreset(name: string): void {
		const p = this.presets[name];
		if (this.ctx && p) this.preset = p;
	}

	setBpm(bpm: number): void {
		if (!Number.isFinite(bpm)) return;
		this.tempo = clampBpm(bpm);
		this.session?.sched.setBpm(this.tempo);
	}

	setLevels(music: number, effects: number): void {
		this.level = { music: clampLevel(music), effects: clampLevel(effects) };
		const ctx = this.ctx;
		if (!ctx) return;
		for (const mix of [this.session?.mix, this.idleMix]) {
			if (!mix) continue;
			mix.musicLevel.gain.setTargetAtTime(
				this.level.music,
				ctx.currentTime,
				LEVEL_GLIDE_S,
			);
			mix.effectsLevel.gain.setTargetAtTime(
				this.level.effects,
				ctx.currentTime,
				LEVEL_GLIDE_S,
			);
		}
	}

	setMuted(voice: Voice, muted: boolean): void {
		if (muted) this.muted.add(voice);
		else this.muted.delete(voice);
	}

	/** Returns the audio-clock time of each note, or none if nothing plays. */
	reward(n: number, timing?: RewardTiming): number[] {
		const ctx = this.ctx;
		if (!ctx || this.hidden) return [];
		this.wake(ctx);
		const every = timing?.every ?? 1;
		const afterS = timing?.afterS ?? 0;
		const after = Math.max(REWARD_LEAD_S, Number.isFinite(afterS) ? afterS : 0);
		const s = this.session;
		if (!s) {
			this.idleMix ??= buildMix(ctx, ctx.destination, this.level);
			const t0 = ctx.currentTime + after;
			const stepS = timing ? stepSeconds(this.tempo) : MUSIC_OFF_STEP_MS / 1000;
			const stepTime = (step: number) => t0 + step * every * stepS;
			const run = rewardRunMusicOff(n);
			scheduleReward(ctx, this.idleMix, run, stepTime);
			return run.notes.map((note) => stepTime(note.step));
		}
		const total = this.expanded.totalSteps;
		const earliest = Math.max(
			ctx.currentTime + REWARD_LEAD_S,
			s.sched.timeOfTick(s.startTick),
		);
		const first = timing
			? this.nearestStep(
					s,
					Math.max(ctx.currentTime + after, earliest),
					earliest,
				)
			: this.firstStep(s, earliest);
		const startStep = first % total;
		const run = rewardRun(this.expanded, startStep, n, every);
		const stepTime = (step: number) =>
			this.stepTime(
				s,
				first +
					(step >= startStep ? step - startStep : step + total - startStep),
			);
		scheduleReward(ctx, s.mix, run, stepTime);
		return run.notes.map((note) => stepTime(note.step));
	}

	private firstStep(s: Session, earliest: number): number {
		// Swing only delays, so the step before the first straight one may still fit.
		let first = Math.max(
			s.startTick / TICKS_PER_STEP,
			Math.ceil(s.sched.tickAt(earliest) / TICKS_PER_STEP - EPS) - 1,
		);
		if (this.stepTime(s, first) < earliest - EPS) first += 1;
		return first;
	}

	private nearestStep(s: Session, target: number, earliest: number): number {
		const lo = Math.max(
			this.firstStep(s, earliest),
			Math.floor(s.sched.tickAt(target) / TICKS_PER_STEP + EPS) - 1,
		);
		let best = lo;
		for (let k = lo + 1; k <= lo + 2; k++)
			if (
				Math.abs(this.stepTime(s, k) - target) <
				Math.abs(this.stepTime(s, best) - target) - EPS
			)
				best = k;
		return best;
	}

	position(): Position | null {
		if (!this.ctx || !this.wantPlay) return null;
		const tick = this.session
			? this.currentTick(this.session)
			: this.resumeTick;
		const step = Math.floor((tick % this.loopTicks) / TICKS_PER_STEP);
		return {
			bar: Math.floor(step / STEPS_PER_BAR) + 1,
			beat: Math.floor((step % STEPS_PER_BAR) / STEPS_PER_BEAT) + 1,
			chord: this.expanded.chordAtStep[step]?.symbol ?? '',
		};
	}

	onHidden(): void {
		const ctx = this.ctx;
		if (!ctx || this.hidden) return;
		this.hidden = true;
		const s = this.session;
		if (s) {
			const barTicks = STEPS_PER_BAR * TICKS_PER_STEP;
			const nextBar =
				Math.ceil(this.currentTick(s) / barTicks - EPS) * barTicks;
			this.resumeTick = nextBar % this.loopTicks;
			this.endSession();
		}
		ctx.suspend().catch(() => {});
	}

	onVisible(): void {
		const ctx = this.ctx;
		if (!ctx) return;
		if (!this.hidden) {
			this.wake(ctx);
			return;
		}
		this.hidden = false;
		ctx.resume().catch(() => {});
		if (this.wantPlay) this.startSession(this.resumeTick);
	}

	lookAhead(seconds: number): void {
		this.aheadS = seconds;
		this.session?.sched.setLookahead(seconds);
	}

	/** Audio time of an absolute step of the music, swing included. */
	private stepTime(s: Session, step: number): number {
		const tick = step * TICKS_PER_STEP;
		const bpm = s.sched.bpmAt(tick);
		const inLoop = tick % this.loopTicks;
		return (
			s.sched.timeOfTick(tick) +
			tickToSeconds(inLoop, bpm, this.tune.swing) -
			(inLoop * stepSeconds(bpm)) / TICKS_PER_STEP
		);
	}

	private currentTick(s: Session): number {
		const now = this.ctx?.currentTime ?? 0;
		return Math.max(s.startTick, Math.floor(s.sched.tickAt(now) + EPS));
	}

	private startSession(fromTick: number): void {
		const ctx = this.ctx;
		if (!ctx || this.session) return;
		const gate = ctx.createGain();
		gate.connect(ctx.destination);
		const mix = buildMix(ctx, gate, this.level);
		const sched: Scheduler = new Scheduler({
			now: () => ctx.currentTime,
			bpm: this.tempo,
			loopTicks: this.loopTicks,
			lookaheadS: this.aheadS,
			onWindow: (w, at) =>
				scheduleWindow(
					ctx,
					mix,
					this.expanded,
					sched.bpm,
					this.tune.swing,
					this.preset,
					w,
					at,
					this.muted,
				),
		});
		sched.start(ctx.currentTime + START_LEAD_S, fromTick);
		sched.pump();
		const timer = this.timers.setInterval(() => sched.pump(), PUMP_MS);
		this.session = { sched, mix, gate, timer, startTick: fromTick };
	}

	private endSession(): void {
		const s = this.session;
		const ctx = this.ctx;
		if (!s || !ctx) return;
		this.session = null;
		s.sched.stop();
		this.timers.clearInterval(s.timer);
		const now = ctx.currentTime;
		const g = s.gate.gain;
		g.cancelScheduledValues(now);
		g.setValueAtTime(1, now);
		g.linearRampToValueAtTime(0, now + STOP_FADE_S);
		this.timers.setTimeout(() => s.gate.disconnect(), RELEASE_AFTER_MS);
	}
}

function clampLevel(v: number): number {
	return Number.isNaN(v) ? 1 : Math.min(1, Math.max(0, v));
}

function clampBpm(bpm: number): number {
	return Math.min(BPM_MAX, Math.max(BPM_MIN, bpm));
}
