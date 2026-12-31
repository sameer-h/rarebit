import { midiToHz } from './theory.ts';

export interface VoicePreset {
	wave: 'pulse12' | 'pulse25' | 'pulse50' | 'soft';
	lowpassHz: number;
	gainDb: number;
	attackMs: number;
	decayMs: number;
	sustain: number;
	releaseMs: number;
	vibrato?: { hz: number; cents: number; delayMs: number };
	echo: boolean;
}
export type PresetSet = {
	name: string;
	lead: VoicePreset;
	arp: VoicePreset;
	drumsDb: number;
};

const PULSE_HARMONICS = 24;
const SOFT_HARMONICS = 16;
const BASS_HARMONICS = 15;
/** The shortest attack and release any envelope may have, so no gain ever jumps. */
const MIN_ATTACK_S = 0.002;
const MIN_RELEASE_S = 0.015;
/** A decay reaches about 95% of the way in its stated time. */
export const DECAY_TC = 3;
/** A release falls about 43 dB in its stated time; the source stops at 1.5 times it. */
export const RELEASE_TC = 5;
const STOP_AFTER_RELEASE = 1.5;
const VIBRATO_FADE_IN_S = 0.15;

const BASS_GAIN = 0.11;
const BASS_ENV = { attackS: 0.003, releaseS: 0.04 };
const BASS_H2_DB = -16;
const BASS_H3_DB = -14;
const SHAKER = { hz: 7000, q: 1.2, attackS: 0.008, decayS: 0.045 };
const SHAKER_GAIN = { accent: 0.32, plain: 0.18 };
const RIM = { hz: 1200, attackS: 0.002, decayS: 0.025, gain: 0.2 };
const KICK = { fromHz: 120, toHz: 50, attackS: 0.002, decayS: 0.11 };
const KICK_GAIN = { normal: 0.2, soft: 0.11 };
const NOISE_SECONDS = 0.5;
const NOISE_SEED = 0x5eed1234;

const dbToGain = (db: number) => 10 ** (db / 20);

/** Fourier cosine terms of a pulse wave: 4/(nπ)·sin(nπ·duty), index 0 is 0. */
export function pulseHarmonics(duty: number, count: number): Float32Array {
	const out = new Float32Array(count + 1);
	for (let n = 1; n <= count; n++)
		out[n] = (4 / (n * Math.PI)) * Math.sin(n * Math.PI * duty);
	return out;
}

function softHarmonics(): Float32Array {
	const out = new Float32Array(SOFT_HARMONICS + 1);
	for (let n = 1; n <= SOFT_HARMONICS; n++)
		out[n] = (n % 2 === 1 ? 1 : 0.15) / (n * n);
	return out;
}

/** A triangle (sine terms) plus an added 2nd and 3rd harmonic (cosine terms). */
function bassHarmonics(): { real: Float32Array; imag: Float32Array } {
	const real = new Float32Array(BASS_HARMONICS + 1);
	const imag = new Float32Array(BASS_HARMONICS + 1);
	const fundamental = 8 / Math.PI ** 2;
	for (let n = 1; n <= BASS_HARMONICS; n += 2)
		imag[n] = (fundamental * ((n - 1) % 4 === 0 ? 1 : -1)) / (n * n);
	real[2] = fundamental * dbToGain(BASS_H2_DB);
	real[3] = fundamental * dbToGain(BASS_H3_DB);
	return { real, imag };
}

type WaveName = VoicePreset['wave'] | 'bass';
const waveCache = new WeakMap<BaseAudioContext, Map<WaveName, PeriodicWave>>();

function periodicWave(ctx: BaseAudioContext, name: WaveName): PeriodicWave {
	let waves = waveCache.get(ctx);
	if (!waves) {
		waves = new Map();
		waveCache.set(ctx, waves);
	}
	const cached = waves.get(name);
	if (cached) return cached;
	const terms =
		name === 'bass'
			? bassHarmonics()
			: (() => {
					const real =
						name === 'soft'
							? softHarmonics()
							: pulseHarmonics(
									{ pulse12: 0.125, pulse25: 0.25, pulse50: 0.5 }[name],
									PULSE_HARMONICS,
								);
					return { real, imag: new Float32Array(real.length) };
				})();
	const wave = ctx.createPeriodicWave(terms.real, terms.imag);
	waves.set(name, wave);
	return wave;
}

const noiseCache = new WeakMap<BaseAudioContext, AudioBuffer>();

/** White noise from a fixed seed (mulberry32), so every hit and every render is identical. */
function noiseBuffer(ctx: BaseAudioContext): AudioBuffer {
	const cached = noiseCache.get(ctx);
	if (cached) return cached;
	const frames = Math.round(NOISE_SECONDS * ctx.sampleRate);
	const buffer = ctx.createBuffer(1, frames, ctx.sampleRate);
	const data = buffer.getChannelData(0);
	let state = NOISE_SEED;
	for (let i = 0; i < frames; i++) {
		state = (state + 0x6d2b79f5) | 0;
		let r = Math.imul(state ^ (state >>> 15), 1 | state);
		r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
		data[i] = (((r ^ (r >>> 14)) >>> 0) / 4294967296) * 2 - 1;
	}
	noiseCache.set(ctx, buffer);
	return buffer;
}

interface Envelope {
	peak: number;
	attackS: number;
	decayS: number;
	sustain: number;
	releaseS: number;
}

/**
 * Shapes a fresh gain node: a linear attack, a decay towards the sustain level,
 * and a release from note end. Returns the time the source may stop.
 */
function envelope(g: GainNode, env: Envelope, t: number, durS: number): number {
	const attackS = Math.max(env.attackS, MIN_ATTACK_S);
	const releaseS = Math.max(env.releaseS, MIN_RELEASE_S);
	const end = Math.max(t + durS, t + attackS);
	g.gain.setValueAtTime(0, t);
	g.gain.linearRampToValueAtTime(env.peak, t + attackS);
	if (env.sustain < 1 && env.decayS > 0)
		g.gain.setTargetAtTime(
			env.peak * env.sustain,
			t + attackS,
			env.decayS / DECAY_TC,
		);
	g.gain.setTargetAtTime(0, end, releaseS / RELEASE_TC);
	return end + releaseS * STOP_AFTER_RELEASE;
}

/** A struck sound: attack then a decay to silence, with no held part. */
function strike(
	g: GainNode,
	peak: number,
	attackS: number,
	decayS: number,
	t: number,
): number {
	return envelope(
		g,
		{ peak, attackS, decayS: 0, sustain: 1, releaseS: decayS },
		t,
		0,
	);
}

function lowpass(ctx: BaseAudioContext, hz: number): BiquadFilterNode {
	const f = ctx.createBiquadFilter();
	f.type = 'lowpass';
	f.frequency.value = hz;
	f.Q.value = 0;
	return f;
}

function release(...nodes: AudioNode[]): () => void {
	return () => {
		for (const n of nodes) n.disconnect();
	};
}

export function playNote(
	ctx: BaseAudioContext,
	dest: AudioNode,
	echo: AudioNode | null,
	preset: VoicePreset,
	midi: number,
	t: number,
	durS: number,
): void {
	const osc = ctx.createOscillator();
	osc.setPeriodicWave(periodicWave(ctx, preset.wave));
	osc.frequency.value = midiToHz(midi);
	const filter = lowpass(ctx, preset.lowpassHz);
	const env = ctx.createGain();
	osc.connect(filter).connect(env).connect(dest);
	if (echo && preset.echo) env.connect(echo);
	const stopAt = envelope(
		env,
		{
			peak: dbToGain(preset.gainDb),
			attackS: preset.attackMs / 1000,
			decayS: preset.decayMs / 1000,
			sustain: preset.sustain,
			releaseS: preset.releaseMs / 1000,
		},
		t,
		durS,
	);
	const nodes: AudioNode[] = [osc, filter, env];
	const v = preset.vibrato;
	if (v) {
		// The LFO starts with the note, so its phase is the same on every pass.
		const lfo = ctx.createOscillator();
		const depth = ctx.createGain();
		lfo.frequency.value = v.hz;
		const from = t + v.delayMs / 1000;
		depth.gain.setValueAtTime(0, t);
		depth.gain.setValueAtTime(0, from);
		depth.gain.linearRampToValueAtTime(v.cents, from + VIBRATO_FADE_IN_S);
		lfo.connect(depth).connect(osc.detune);
		lfo.start(t);
		lfo.stop(stopAt);
		nodes.push(lfo, depth);
	}
	osc.onended = release(...nodes);
	osc.start(t);
	osc.stop(stopAt);
}

export function playBass(
	ctx: BaseAudioContext,
	dest: AudioNode,
	midi: number,
	t: number,
	durS: number,
): void {
	const osc = ctx.createOscillator();
	osc.setPeriodicWave(periodicWave(ctx, 'bass'));
	osc.frequency.value = midiToHz(midi);
	const env = ctx.createGain();
	osc.connect(env).connect(dest);
	const stopAt = envelope(
		env,
		{ peak: BASS_GAIN, decayS: 0, sustain: 1, ...BASS_ENV },
		t,
		durS,
	);
	osc.onended = release(osc, env);
	osc.start(t);
	osc.stop(stopAt);
}

export function playDrum(
	ctx: BaseAudioContext,
	dest: AudioNode,
	voice: 'shaker' | 'rim' | 'kick',
	t: number,
	accent: boolean,
	levelDb: number,
): void {
	const level = dbToGain(levelDb);
	const env = ctx.createGain();
	env.connect(dest);
	if (voice === 'shaker') {
		const src = ctx.createBufferSource();
		src.buffer = noiseBuffer(ctx);
		const band = ctx.createBiquadFilter();
		band.type = 'bandpass';
		band.frequency.value = SHAKER.hz;
		band.Q.value = SHAKER.q;
		src.connect(band).connect(env);
		const peak = (accent ? SHAKER_GAIN.accent : SHAKER_GAIN.plain) * level;
		const stopAt = strike(env, peak, SHAKER.attackS, SHAKER.decayS, t);
		src.onended = release(src, band, env);
		src.start(t, 0);
		src.stop(stopAt);
		return;
	}
	const osc = ctx.createOscillator();
	osc.connect(env);
	let stopAt: number;
	if (voice === 'rim') {
		osc.type = 'triangle';
		osc.frequency.value = RIM.hz;
		stopAt = strike(env, RIM.gain * level, RIM.attackS, RIM.decayS, t);
	} else {
		osc.type = 'sine';
		osc.frequency.setValueAtTime(KICK.fromHz, t);
		osc.frequency.exponentialRampToValueAtTime(KICK.toHz, t + KICK.decayS);
		const peak = (accent ? KICK_GAIN.normal : KICK_GAIN.soft) * level;
		stopAt = strike(env, peak, KICK.attackS, KICK.decayS, t);
	}
	osc.onended = release(osc, env);
	osc.start(t);
	osc.stop(stopAt);
}
