import assert from 'node:assert/strict';
import { test } from 'node:test';
import { OfflineAudioContext } from 'node-web-audio-api';
import { correlation, peakDb, rmsDb } from '../../src/audio/metrics.ts';
import {
	buildMix,
	cutGateSeconds,
	REWARD_VOICE,
	renderOffline,
	scheduleReward,
	scheduleWindow,
	softClip,
} from '../../src/audio/render.ts';
import type { RewardRun } from '../../src/audio/reward.ts';
import { stepSeconds, tickToSeconds } from '../../src/audio/scheduler.ts';
import { expandTune, type Voice } from '../../src/audio/score.ts';
import { DECAY_TC, RELEASE_TC } from '../../src/audio/voices.ts';
import { groove } from '../../themes/rarebit/tunes/groove.tune.ts';
import { presets } from '../../themes/rarebit/tunes/presets.ts';

/** node-web-audio-api's classes are typed apart from the DOM lib; they implement the same surface. */
const Ctx = OfflineAudioContext as unknown as new (
	ch: number,
	frames: number,
	rate: number,
) => globalThis.OfflineAudioContext;

const tune = { ...groove, bpm: 120 }; // one step is exactly 6,000 frames at 48 kHz
const loopFrames = 64 * 6000; // one pass of four bars

for (const name of ['chip', 'soft', 'glass'] as const) {
	test(`${name}: audible, no clipping, seamless loop`, async () => {
		const x = await renderOffline(Ctx, tune, presets[name], 3);
		assert.ok(peakDb(x) <= -1, `peak ${peakDb(x)}`);
		// Ruling R22: the soft clip is a safety net; music alone stays in its linear range.
		assert.ok(peakDb(x) <= -3, `music alone peak ${peakDb(x)}`);
		assert.ok(rmsDb(x) >= -40, `rms ${rmsDb(x)}`);
		const pass2 = x.subarray(loopFrames, 2 * loopFrames);
		const pass3 = x.subarray(2 * loopFrames, 3 * loopFrames);
		assert.ok(correlation(pass2, pass3) >= 0.99);
	});
}

test('every voice is audible alone', async () => {
	for (const solo of [
		'lead',
		'arp',
		'bass',
		'shaker',
		'rim',
		'kick',
	] as const) {
		const x = await renderOffline(Ctx, tune, presets.chip, 1, { solo });
		assert.ok(rmsDb(x) >= -60, `${solo} rms ${rmsDb(x)}`);
	}
});

test('a preset plays every drum at its own level', async () => {
	const drop = presets.soft.drumsDb - presets.chip.drumsDb;
	assert.equal(drop, -3);
	for (const solo of ['shaker', 'rim', 'kick'] as const) {
		const loud = await renderOffline(Ctx, tune, presets.chip, 1, { solo });
		const quiet = await renderOffline(Ctx, tune, presets.soft, 1, { solo });
		const got = rmsDb(quiet) - rmsDb(loud);
		assert.ok(Math.abs(got - drop) < 0.05, `${solo}: ${got} dB`);
	}
});

test('an eight-note reward over the music stays under the ceiling', async () => {
	for (const startStep of [0, 14, 30, 62]) {
		const x = await renderOffline(Ctx, tune, presets.chip, 2, {
			reward: { startStep, n: 8 },
		});
		assert.ok(peakDb(x) <= -1, `start ${startStep} peak ${peakDb(x)}`);
	}
});

test('a reward run alone is clearly audible and not too loud', async () => {
	for (const startStep of [0, 14, 30, 62]) {
		const x = await renderOffline(Ctx, tune, presets.chip, 2, {
			reward: { startStep, n: 8 },
			rewardOnly: true,
		});
		const peak = peakDb(x);
		assert.ok(peak >= -16 && peak <= -6, `start ${startStep} peak ${peak}`);
		// The first two seconds of the run, which starts at its own step.
		const from = Math.round(
			tickToSeconds(startStep * 12, tune.bpm, tune.swing) * 48000,
		);
		const rms = rmsDb(x.subarray(from, from + 2 * 48000));
		assert.ok(rms >= -45, `start ${startStep} rms ${rms}`);
	}
});

test('a cut ring is 30 dB under sustain by the next step at any tempo and swing', () => {
	const v = REWARD_VOICE;
	const attackS = v.attackMs / 1000;
	const decayTau = v.decayMs / 1000 / DECAY_TC;
	const releaseTau = v.releaseMs / 1000 / RELEASE_TC;
	for (let bpm = 92; bpm <= 124; bpm++) {
		for (let k = 0; k <= 20; k++) {
			const swing = 0.5 + k * 0.005;
			for (const step of [0, 1]) {
				const next =
					tickToSeconds((step + 1) * 12, bpm, swing) -
					tickToSeconds(step * 12, bpm, swing);
				const gate = cutGateSeconds(next, releaseTau);
				assert.ok(gate >= 0.02, `bpm ${bpm} swing ${swing} gate ${gate}`);
				// The envelope as playNote shapes it, relative to its peak.
				const end = Math.max(gate, attackS);
				const atEnd =
					v.sustain + (1 - v.sustain) * Math.exp(-(end - attackS) / decayTau);
				const atNext = atEnd * Math.exp(-(next - end) / releaseTau);
				const db = 20 * Math.log10(atNext / v.sustain);
				assert.ok(db <= -30, `bpm ${bpm} swing ${swing} step ${step}: ${db}`);
			}
		}
	}
});

test('the soft clip is linear to −3 dBFS, monotonic, and never above −1 dBFS', () => {
	const knee = 10 ** (-3 / 20);
	const ceiling = 10 ** (-1 / 20);
	for (let i = 0; i <= 1000; i++) {
		const x = (knee * i) / 1000;
		assert.equal(softClip(x), x);
		assert.equal(softClip(-x), -x);
	}
	let previous = softClip(-4);
	for (let i = 1; i <= 8000; i++) {
		const x = -4 + i / 1000;
		const y = softClip(x);
		assert.ok(y >= previous, `not monotonic at ${x}`);
		assert.ok(Math.abs(y) <= ceiling, `above the ceiling at ${x}: ${y}`);
		previous = y;
	}
});

test('a tempo change during play glides the echo instead of setting it', () => {
	const ctx = new Ctx(1, 48000, 48000);
	const mix = buildMix(ctx);
	const delayTime = (mix.echo as DelayNode).delayTime;
	const e = expandTune(groove);
	const all = new Set<Voice>(['lead', 'arp', 'bass', 'shaker', 'rim', 'kick']);
	const window = (bpm: number, fromTick: number) =>
		scheduleWindow(
			ctx,
			mix,
			e,
			bpm,
			0.5,
			presets.chip,
			{ fromTick, toTick: fromTick + 12 },
			(tick) => (tick * stepSeconds(bpm)) / 12,
			all,
		);
	window(120, 0);
	assert.ok(Math.abs(delayTime.value - 3 * stepSeconds(120)) < 1e-6);
	const targets: number[] = [];
	const glide = delayTime.setTargetAtTime.bind(delayTime);
	Object.assign(delayTime, {
		setTargetAtTime: (v: number, t: number, tc: number) => {
			targets.push(v);
			return glide(v, t, tc);
		},
	});
	window(96, 12);
	assert.ok(
		Math.abs(delayTime.value - 3 * stepSeconds(120)) < 1e-6,
		'the delay time was set outright',
	);
	assert.equal(targets.length, 1);
	assert.ok(Math.abs((targets[0] ?? 0) - 3 * stepSeconds(96)) < 1e-9);
	window(96, 24);
	assert.equal(targets.length, 1);
});

test('a cut ring is 30 dB under its held level 10 ms into the next step', async () => {
	const rate = 48000;
	const ctx = new Ctx(1, rate, rate);
	const mix = buildMix(ctx);
	const stepS = stepSeconds(120);
	const t0 = 0.1;
	const run: RewardRun = {
		notes: [{ step: 0, midi: 79 }],
		doubleMidi: 74,
		ring: 'cut',
	};
	scheduleReward(ctx, mix, run, (step) => t0 + step * stepS);
	const x = (await ctx.startRendering()).getChannelData(0);
	const frame = (s: number) => Math.round(s * rate);
	const gate = cutGateSeconds(
		stepS,
		REWARD_VOICE.releaseMs / 1000 / RELEASE_TC,
	);
	const held = rmsDb(x.subarray(frame(t0 + 0.03), frame(t0 + gate)));
	const after = rmsDb(x.subarray(frame(t0 + stepS), frame(t0 + stepS + 0.01)));
	assert.ok(held >= -40, `held ${held}`);
	assert.ok(after <= held - 30, `held ${held} after ${after}`);
});

test('the music ducks under a reward run and comes back after it', async () => {
	// A run of 8 from step 16 lasts 2 s to 3 s; with its ring, hold and restore it is over by 4 s.
	const reward = { startStep: 16, n: 8 };
	const rate = 48000;
	const span = (x: Float32Array, fromS: number, toS: number) =>
		x.subarray(Math.round(fromS * rate), Math.round(toS * rate));
	const alone = await renderOffline(Ctx, tune, presets.chip, 1, {
		reward,
		rewardOnly: true,
	});
	for (const [solo, expected] of [
		['arp', -6],
		['lead', -14],
	] as const) {
		const music = await renderOffline(Ctx, tune, presets.chip, 1, { solo });
		const both = await renderOffline(Ctx, tune, presets.chip, 1, {
			solo,
			reward,
		});
		// Below −3 dBFS the clip is the identity, so subtracting the run alone is exact.
		assert.ok(peakDb(both) <= -3, `${solo} peak ${peakDb(both)}`);
		const ducked = both.map((v, i) => v - (alone[i] ?? 0));
		const change = (fromS: number, toS: number) =>
			rmsDb(span(ducked, fromS, toS)) - rmsDb(span(music, fromS, toS));
		const during = change(2.1, 2.875);
		assert.ok(
			Math.abs(during - expected) <= 1,
			`${solo} during the run: ${during.toFixed(2)} dB`,
		);
		const before = change(0, 1.9);
		const after = change(4.5, 8);
		assert.ok(Math.abs(before) <= 0.1, `${solo} before: ${before} dB`);
		assert.ok(Math.abs(after) <= 0.1, `${solo} after: ${after} dB`);
	}
});

test('the music level scales the music and leaves the effects alone', async () => {
	const full = await renderOffline(Ctx, tune, presets.chip, 1);
	const half = await renderOffline(Ctx, tune, presets.chip, 1, {
		levels: { music: 0.5, effects: 1 },
	});
	const drop = rmsDb(half) - rmsDb(full);
	assert.ok(Math.abs(drop + 6) <= 0.2, `music at 0.5: ${drop} dB`);
	const reward = { startStep: 16, n: 8 };
	const silent = await renderOffline(Ctx, tune, presets.chip, 1, {
		reward,
		levels: { music: 0, effects: 1 },
	});
	const alone = await renderOffline(Ctx, tune, presets.chip, 1, {
		reward,
		rewardOnly: true,
	});
	const off = rmsDb(silent) - rmsDb(alone);
	assert.ok(
		Math.abs(off) <= 0.5,
		`music at 0 against the run alone: ${off} dB`,
	);
});
