import type { RewardRun } from './reward.ts';
import { RING_MS, rewardRun } from './reward.ts';
import { stepSeconds, type TickWindow, tickToSeconds } from './scheduler.ts';
import type { Expanded, Tune, Voice } from './score.ts';
import { expandTune, TICKS_PER_STEP } from './score.ts';
import type { PresetSet, VoicePreset } from './voices.ts';
import { playBass, playDrum, playNote, RELEASE_TC } from './voices.ts';

export interface Mix {
	music: GainNode;
	lead: GainNode;
	sfx: GainNode;
	echo: AudioNode;
	master: AudioNode;
	musicLevel: GainNode;
	effectsLevel: GainNode;
}

export interface Levels {
	music: number;
	effects: number;
}

export const FULL_LEVELS: Levels = { music: 1, effects: 1 };

const SAMPLE_RATE = 48000;
const TAIL_S = 1;
const ECHO = { steps: 3, feedback: 0.22, lowpassHz: 2000, wetDb: -16 };
/** A live tempo change moves the echo time this smoothly rather than jumping. */
const ECHO_GLIDE_S = 0.05;
/** The soft clip is linear below this level and approaches its ceiling above it. */
const CLIP_KNEE_DB = -3;
const CLIP_CEILING_DB = -1;
/** The clip curve covers inputs up to this many times full scale. */
const CLIP_RANGE = 4;
const CLIP_POINTS = 8193;
const DUCK = { leadDb: -14, musicDb: -6, timeConstantS: 0.01, holdS: 0.25 };
const RESTORE_S = 0.13;
/**
 * A cut ring releases far enough ahead of the next step to be 36 dB down when it
 * starts: 30 dB under sustain plus 6 dB for a decay that has not yet reached it.
 */
const CUT_DROP_DB = 36;
const MIN_CUT_GATE_S = 0.02;
export const REWARD_VOICE: VoicePreset = {
	wave: 'pulse25',
	lowpassHz: 5000,
	gainDb: -15,
	attackMs: 2,
	decayMs: 80,
	sustain: 0.5,
	releaseMs: 40,
	echo: false,
};
/** Gain of the doubled tone under the last reward note, relative to it. */
const DOUBLE_DB = -4;

const dbToGain = (db: number) => 10 ** (db / 20);

/** Each mix's echo delay line, so its time can follow the tempo. */
const echoDelays = new WeakMap<Mix, DelayNode>();
/** The echo time each mix's notes were last scheduled with. */
const echoTimes = new WeakMap<Mix, number>();

/**
 * The master's soft clip: the identity below −3 dBFS, then a tanh shoulder with
 * slope 1 at the knee that approaches −1 dBFS and never passes it.
 */
export function softClip(x: number): number {
	const knee = dbToGain(CLIP_KNEE_DB);
	const room = dbToGain(CLIP_CEILING_DB) - knee;
	const a = Math.abs(x);
	if (a <= knee) return x;
	return Math.sign(x) * (knee + room * Math.tanh((a - knee) / room));
}

/** The largest float32 at or below the ceiling, so storing the curve cannot round up past it. */
function float32Ceiling(): number {
	const c = dbToGain(CLIP_CEILING_DB);
	const f = Math.fround(c);
	return f <= c ? f : Math.fround(f - f * 2 ** -24);
}

function softClipCurve(): Float32Array<ArrayBuffer> {
	const top = float32Ceiling();
	const curve = new Float32Array(CLIP_POINTS);
	for (let i = 0; i < CLIP_POINTS; i++) {
		const y = softClip(CLIP_RANGE * ((2 * i) / (CLIP_POINTS - 1) - 1));
		curve[i] = Math.max(-top, Math.min(top, y));
	}
	return curve;
}

/**
 * How long a cut ring may hold before its release, so that by the next step
 * (where a clash can first sound) it has fallen CUT_DROP_DB. Never under 20 ms.
 */
export function cutGateSeconds(
	secondsToNextStep: number,
	releaseTau: number,
): number {
	const releaseS = releaseTau * Math.log(dbToGain(CUT_DROP_DB));
	return Math.max(MIN_CUT_GATE_S, secondsToNextStep - releaseS);
}

/**
 * Lead and music buses (ducked separately), an effects bus, and an echo whose
 * return joins the music bus; all feed a master with a soft clip.
 */
export function buildMix(
	ctx: BaseAudioContext,
	out: AudioNode = ctx.destination,
	levels: Levels = FULL_LEVELS,
): Mix {
	const master = ctx.createGain();
	const scale = ctx.createGain();
	scale.gain.value = 1 / CLIP_RANGE;
	const clip = ctx.createWaveShaper();
	clip.curve = softClipCurve();
	master.connect(scale).connect(clip).connect(out);

	const music = ctx.createGain();
	const lead = ctx.createGain();
	const sfx = ctx.createGain();
	const musicLevel = ctx.createGain();
	musicLevel.gain.value = levels.music;
	const effectsLevel = ctx.createGain();
	effectsLevel.gain.value = levels.effects;
	musicLevel.connect(master);
	effectsLevel.connect(master);
	music.connect(musicLevel);
	lead.connect(musicLevel);
	sfx.connect(effectsLevel);

	const delay = ctx.createDelay(2);
	delay.delayTime.value = ECHO.steps * stepSeconds(108);
	const tone = ctx.createBiquadFilter();
	tone.type = 'lowpass';
	tone.frequency.value = ECHO.lowpassHz;
	tone.Q.value = 0;
	const feedback = ctx.createGain();
	feedback.gain.value = ECHO.feedback;
	const wet = ctx.createGain();
	wet.gain.value = dbToGain(ECHO.wetDb);
	delay.connect(tone).connect(feedback).connect(delay);
	tone.connect(wet).connect(music);

	const mix = {
		music,
		lead,
		sfx,
		echo: delay,
		master,
		musicLevel,
		effectsLevel,
	};
	echoDelays.set(mix, delay);
	return mix;
}

/** The first setting, before anything has played, is exact; later changes glide. */
function setEchoTempo(ctx: BaseAudioContext, mix: Mix, bpm: number): void {
	const delay = echoDelays.get(mix);
	if (!delay) return;
	const s = ECHO.steps * stepSeconds(bpm);
	const previous = echoTimes.get(mix);
	echoTimes.set(mix, s);
	if (previous === undefined) {
		if (Math.abs(delay.delayTime.value - s) > 1e-9) delay.delayTime.value = s;
	} else if (Math.abs(previous - s) > 1e-9) {
		delay.delayTime.setTargetAtTime(s, ctx.currentTime, ECHO_GLIDE_S);
	}
}

/** Plays every event of the loop that starts in this window of absolute ticks. */
export function scheduleWindow(
	ctx: BaseAudioContext,
	mix: Mix,
	e: Expanded,
	bpm: number,
	swing: number,
	presets: PresetSet,
	w: TickWindow,
	timeOfTick: (tick: number) => number,
	muted: Set<Voice>,
): void {
	setEchoTempo(ctx, mix, bpm);
	const loopTicks = e.totalSteps * TICKS_PER_STEP;
	const straightTickS = stepSeconds(bpm) / TICKS_PER_STEP;
	const at = (tick: number) =>
		timeOfTick(tick) +
		tickToSeconds(tick % loopTicks, bpm, swing) -
		(tick % loopTicks) * straightTickS;
	for (const ev of e.events) {
		if (muted.has(ev.voice)) continue;
		const first =
			ev.tick + Math.ceil((w.fromTick - ev.tick) / loopTicks) * loopTicks;
		for (let tick = first; tick < w.toTick; tick += loopTicks) {
			const t = at(tick);
			const durS = at(tick + ev.durTicks) - t;
			const midi = ev.midi ?? 0;
			if (ev.voice === 'lead')
				playNote(ctx, mix.lead, mix.echo, presets.lead, midi, t, durS);
			else if (ev.voice === 'arp')
				playNote(ctx, mix.music, mix.echo, presets.arp, midi, t, durS);
			else if (ev.voice === 'bass') playBass(ctx, mix.music, midi, t, durS);
			else
				playDrum(
					ctx,
					mix.music,
					ev.voice,
					t,
					ev.accent ?? false,
					presets.drumsDb,
				);
		}
	}
}

function duck(p: AudioParam, toDb: number, from: number, until: number): void {
	const low = dbToGain(toDb);
	if (typeof p.cancelAndHoldAtTime === 'function') p.cancelAndHoldAtTime(from);
	else p.cancelScheduledValues(from);
	p.setTargetAtTime(low, from, DUCK.timeConstantS);
	// After 25 time constants the decay has arrived, so anchoring here does not jump.
	p.setValueAtTime(low, until);
	p.linearRampToValueAtTime(1, until + RESTORE_S);
}

/**
 * Plays a reward run on the effects bus. `stepTime` gives the audio time of each
 * of the run's steps, and of the step after the last (`last.step + 1`, which may
 * equal the loop length). The music ducks for the run and 250 ms past its end.
 */
export function scheduleReward(
	ctx: BaseAudioContext,
	mix: Mix,
	run: RewardRun,
	stepTime: (step: number) => number,
): void {
	const times = run.notes.map((n) => stepTime(n.step));
	const first = times[0];
	const lastTime = times.at(-1);
	const last = run.notes.at(-1);
	if (first === undefined || lastTime === undefined || !last) return;
	run.notes.slice(0, -1).forEach((n, i) => {
		const t = times[i] ?? first;
		const next = times[i + 1] ?? t;
		playNote(ctx, mix.sfx, null, REWARD_VOICE, n.midi, t, next - t);
	});
	const ringS =
		run.ring === 'full'
			? RING_MS / 1000
			: cutGateSeconds(
					stepTime(last.step + 1) - lastTime,
					REWARD_VOICE.releaseMs / 1000 / RELEASE_TC,
				);
	playNote(ctx, mix.sfx, null, REWARD_VOICE, last.midi, lastTime, ringS);
	playNote(
		ctx,
		mix.sfx,
		null,
		{ ...REWARD_VOICE, gainDb: REWARD_VOICE.gainDb + DOUBLE_DB },
		run.doubleMidi,
		lastTime,
		ringS,
	);
	const until = lastTime + ringS + DUCK.holdS;
	duck(mix.lead.gain, DUCK.leadDb, first, until);
	duck(mix.music.gain, DUCK.musicDb, first, until);
}

const ALL_VOICES: Voice[] = ['lead', 'arp', 'bass', 'shaker', 'rim', 'kick'];

/** Renders `loops` passes of the form plus a 1 s tail, mono at 48 kHz. */
export async function renderOffline(
	Ctx: new (ch: number, frames: number, rate: number) => OfflineAudioContext,
	tune: Tune,
	presets: PresetSet,
	loops: number,
	opts?: {
		solo?: Voice;
		reward?: { startStep: number; n: number };
		/** Silences every music voice, so only the reward run sounds. */
		rewardOnly?: boolean;
		levels?: Levels;
	},
): Promise<Float32Array> {
	const e = expandTune(tune);
	const loopTicks = e.totalSteps * TICKS_PER_STEP;
	const tickS = stepSeconds(tune.bpm) / TICKS_PER_STEP;
	const seconds = loops * loopTicks * tickS + TAIL_S;
	const ctx = new Ctx(1, Math.round(seconds * SAMPLE_RATE), SAMPLE_RATE);
	const mix = buildMix(ctx, ctx.destination, opts?.levels);
	const solo = opts?.solo;
	const muted = new Set(
		opts?.rewardOnly
			? ALL_VOICES
			: solo
				? ALL_VOICES.filter((v) => v !== solo)
				: [],
	);
	scheduleWindow(
		ctx,
		mix,
		e,
		tune.bpm,
		tune.swing,
		presets,
		{ fromTick: 0, toTick: loops * loopTicks },
		(tick) => tick * tickS,
		muted,
	);
	const reward = opts?.reward;
	if (reward) {
		const run = rewardRun(e, reward.startStep, reward.n);
		const stepTime = (step: number) => {
			const abs = step >= reward.startStep ? step : step + e.totalSteps;
			return tickToSeconds(abs * TICKS_PER_STEP, tune.bpm, tune.swing);
		};
		scheduleReward(ctx, mix, run, stepTime);
	}
	const buffer = await ctx.startRendering();
	return new Float32Array(buffer.getChannelData(0));
}
