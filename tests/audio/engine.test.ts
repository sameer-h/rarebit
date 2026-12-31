import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AudioEngine, type EngineTimers } from '../../src/audio/engine.ts';
import { MUSIC_OFF_STEP_MS, rewardRun } from '../../src/audio/reward.ts';
import { stepSeconds, tickToSeconds } from '../../src/audio/scheduler.ts';
import { expandTune } from '../../src/audio/score.ts';
import { midiToHz } from '../../src/audio/theory.ts';
import { groove } from '../../themes/rarebit/tunes/groove.tune.ts';
import { presets } from '../../themes/rarebit/tunes/presets.ts';

interface Start {
	kind: 'osc' | 'buffer';
	t: number;
	/** The context's clock when the start was scheduled. */
	at: number;
}

interface FakeContext {
	currentTime: number;
	state: 'suspended' | 'running';
	sampleRate: number;
	destination: object;
	starts: Start[];
	/** Frequency parameters of every filter made, in order. */
	filters: { value: number }[];
	/** Frequency parameters of every oscillator made, in order. */
	oscs: { value: number }[];
	/** Every linear ramp: target value, end time, and the clock when it was set. */
	ramps: { v: number; t: number; at: number }[];
	calls: string[];
	allowed: boolean;
	resume(): Promise<void>;
	suspend(): Promise<void>;
	[factory: string]: unknown;
}

function makeFakeContext(
	opts: {
		cancelAndHold?: boolean;
		failResumes?: number;
		gesture?: boolean;
	} = {},
): FakeContext {
	let failResumes = opts.failResumes ?? 0;
	const pending: (() => void)[] = [];
	const ctx: FakeContext = {
		currentTime: 0,
		state: 'suspended',
		sampleRate: 48000,
		destination: {},
		starts: [],
		filters: [],
		oscs: [],
		ramps: [],
		calls: [],
		allowed: false,
		resume() {
			ctx.calls.push('resume');
			if (opts.gesture) {
				if (!ctx.allowed)
					return new Promise<void>((resolve) => pending.push(resolve));
				ctx.state = 'running';
				for (const settle of pending.splice(0)) settle();
				return Promise.resolve();
			}
			if (failResumes > 0) {
				failResumes--;
				return Promise.reject(new Error('resume refused'));
			}
			ctx.state = 'running';
			return Promise.resolve();
		},
		suspend() {
			ctx.state = 'suspended';
			ctx.calls.push('suspend');
			return Promise.resolve();
		},
	};
	const param = () => {
		const p: Record<string, unknown> = {
			value: 0,
			setValueAtTime: () => p,
			linearRampToValueAtTime: (v: number, t: number) => {
				ctx.ramps.push({ v, t, at: ctx.currentTime });
				return p;
			},
			exponentialRampToValueAtTime: () => p,
			setTargetAtTime: () => p,
			cancelScheduledValues: () => {
				ctx.calls.push('cancelScheduledValues');
				return p;
			},
		};
		if (opts.cancelAndHold !== false)
			p.cancelAndHoldAtTime = () => {
				ctx.calls.push('cancelAndHoldAtTime');
				return p;
			};
		return p;
	};
	const node = (extra: Record<string, unknown> = {}) => {
		const n: Record<string, unknown> = {
			connect: (to: unknown) => to,
			disconnect: () => {},
			onended: null,
			...extra,
		};
		return n;
	};
	const source = (kind: Start['kind'], extra: Record<string, unknown>) =>
		node({
			start: (t: number) => ctx.starts.push({ kind, t, at: ctx.currentTime }),
			stop: () => {},
			...extra,
		});
	ctx.createGain = () => node({ gain: param() });
	ctx.createOscillator = () => {
		const o = source('osc', {
			type: 'sine',
			frequency: param(),
			detune: param(),
			setPeriodicWave: () => {},
		});
		ctx.oscs.push(o.frequency as { value: number });
		return o;
	};
	ctx.createBufferSource = () => source('buffer', { buffer: null });
	ctx.createBiquadFilter = () => {
		const f = node({ type: 'lowpass', frequency: param(), Q: param() });
		ctx.filters.push(f.frequency as { value: number });
		return f;
	};
	ctx.createDelay = () => node({ delayTime: param() });
	ctx.createWaveShaper = () => node({ curve: null });
	ctx.createPeriodicWave = () => ({});
	ctx.createBuffer = (_ch: number, frames: number) => ({
		getChannelData: () => new Float32Array(frames),
	});
	return ctx;
}

function makeTimers() {
	const intervals = new Map<number, () => void>();
	const timeouts: (() => void)[] = [];
	let next = 1;
	const timers: EngineTimers = {
		setInterval: (fn) => {
			intervals.set(next, fn);
			return next++;
		},
		clearInterval: (id) => {
			intervals.delete(id as number);
		},
		setTimeout: (fn) => {
			timeouts.push(fn);
			return next++;
		},
	};
	return { timers, intervals, timeouts };
}

/** Moves the fake clock forward in 25 ms ticks, firing the engine's timer each time. */
function advance(
	ctx: FakeContext,
	intervals: Map<number, () => void>,
	seconds: number,
): void {
	const end = ctx.currentTime + seconds;
	while (ctx.currentTime < end - 1e-9) {
		ctx.currentTime = Math.min(end, ctx.currentTime + 0.025);
		for (const fn of intervals.values()) fn();
	}
}

async function setup(
	opts: { cancelAndHold?: boolean; failResumes?: number } = {},
) {
	const ctx = makeFakeContext(opts);
	const { timers, intervals, timeouts } = makeTimers();
	const e = new AudioEngine(
		(() => ctx) as never,
		groove,
		presets,
		'chip',
		timers,
	);
	await e.unlock();
	return { ctx, e, intervals, timeouts };
}

/** Times of shaker hits: the only buffer sources, one on every even step. */
const shakers = (ctx: FakeContext) =>
	ctx.starts.filter((s) => s.kind === 'buffer').map((s) => s.t);

const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;

const expanded = expandTune(groove);

/**
 * The position the clock should be at, read from the shaker hits already
 * sounded: hit j is step 2j, and steps 2j and 2j + 1 share a bar and beat.
 */
function heardPosition(ctx: FakeContext) {
	const j = shakers(ctx).filter((t) => t <= ctx.currentTime + 1e-9).length - 1;
	const step = (2 * j) % expanded.totalSteps;
	return {
		bar: Math.floor(step / 16) + 1,
		beat: Math.floor((step % 16) / 4) + 1,
		chord: expanded.chordAtStep[step]?.symbol,
	};
}

/** Fails the test if a promise rejection goes unhandled while `fn` runs. */
async function noUnhandledRejection(fn: () => void): Promise<void> {
	const seen: unknown[] = [];
	const onRejection = (reason: unknown) => seen.push(reason);
	process.on('unhandledRejection', onRejection);
	try {
		fn();
		await new Promise((r) => setImmediate(r));
		await new Promise((r) => setImmediate(r));
	} finally {
		process.off('unhandledRejection', onRejection);
	}
	assert.deepEqual(seen, []);
}

test('no audio context exists before unlock', async () => {
	let made = 0;
	const fake = () => {
		made++;
		return makeFakeContext();
	};
	const e = new AudioEngine(fake as never, groove, presets, 'chip');
	assert.equal(made, 0);
	e.play();
	e.reward(3);
	e.setPreset('soft');
	assert.equal(made, 0);
	assert.equal(e.playing, false);
	await e.unlock();
	await e.unlock();
	assert.equal(made, 1);
	assert.equal(e.unlocked, true);
});

test('tempo is clamped and position is null when stopped', async () => {
	const e = new AudioEngine(
		(() => makeFakeContext()) as never,
		groove,
		presets,
		'chip',
	);
	await e.unlock();
	e.setBpm(300);
	e.play();
	assert.equal(e.position()?.bar, 1);
	e.stop();
	assert.equal(e.position(), null);
});

test('tempo is clamped to 92–124', async () => {
	const { e } = await setup();
	assert.equal(e.bpm, 108);
	e.setBpm(300);
	assert.equal(e.bpm, 124);
	e.setBpm(10);
	assert.equal(e.bpm, 92);
});

test('unlock resumes the context, and twice makes one context', async () => {
	let made = 0;
	const ctx = makeFakeContext();
	const e = new AudioEngine(
		(() => {
			made++;
			return ctx;
		}) as never,
		groove,
		presets,
		'chip',
		makeTimers().timers,
	);
	await Promise.all([e.unlock(), e.unlock()]);
	assert.equal(made, 1);
	assert.equal(ctx.state, 'running');
});

test('music plays in time from bar 1, never in the past, one timer', async () => {
	const { ctx, e, intervals } = await setup();
	ctx.currentTime = 2;
	e.play();
	e.play();
	assert.equal(intervals.size, 1);
	assert.equal(e.playing, true);
	advance(ctx, intervals, 4);
	assert.ok(ctx.starts.length > 0);
	for (const s of ctx.starts) assert.ok(s.t >= s.at - 1e-9, `${s.t} < ${s.at}`);
	const hits = shakers(ctx);
	const first = hits[0] ?? Number.NaN;
	assert.ok(first >= 2);
	for (const [i, t] of hits.entries())
		assert.ok(near(t, first + i * 2 * stepSeconds(108)), `hit ${i}`);
	// Four seconds at 108 bpm is 28.8 steps, so the clock is in bar 2.
	const p = e.position();
	assert.equal(p?.bar, 2);
	assert.equal(p?.chord, 'B7b9');
	e.stop();
	e.stop();
	assert.equal(intervals.size, 0);
	assert.equal(e.playing, false);
});

test('stop silences what was already scheduled and frees it later', async () => {
	const { ctx, e, intervals, timeouts } = await setup();
	e.play();
	advance(ctx, intervals, 1);
	const before = ctx.starts.length;
	const stopAt = ctx.currentTime;
	e.stop();
	const fades = ctx.ramps.filter(
		(r) => r.at === stopAt && r.v === 0 && r.t > stopAt && r.t <= stopAt + 0.02,
	);
	assert.equal(fades.length, 1, 'one fade to silence within 20 ms');
	advance(ctx, intervals, 1);
	assert.equal(ctx.starts.length, before);
	assert.equal(timeouts.length, 1);
	for (const fn of timeouts) fn();
});

test('the music starts in the preset named at construction', async () => {
	const ctx = makeFakeContext();
	const { timers, intervals, timeouts } = makeTimers();
	const e = new AudioEngine(
		(() => ctx) as never,
		groove,
		presets,
		'glass',
		timers,
	);
	await e.unlock();
	e.play();
	advance(ctx, intervals, 9);
	const made = ctx.filters.map((f) => f.value);
	assert.ok(made.includes(presets.glass.lead.lowpassHz));
	assert.ok(made.includes(presets.glass.arp.lowpassHz));
	assert.ok(!made.includes(presets.chip.lead.lowpassHz));
	assert.ok(!made.includes(presets.chip.arp.lowpassHz));
	e.stop();
	for (const fn of timeouts) fn();
});

test('a starting preset that does not exist is refused', () => {
	assert.throws(
		() =>
			new AudioEngine(
				(() => makeFakeContext()) as never,
				groove,
				presets,
				'no-such-preset',
			),
		/no preset named "no-such-preset"/,
	);
});

test('a preset switch keeps the position and the beat', async () => {
	const { ctx, e, intervals } = await setup();
	e.play();
	advance(ctx, intervals, 1.3);
	const glassLead = presets.glass.lead.lowpassHz;
	const madeBefore = ctx.filters.length;
	assert.ok(!ctx.filters.some((f) => f.value === glassLead));
	e.setPreset('glass');
	for (let i = 0; i < 20; i++) {
		advance(ctx, intervals, 0.1);
		assert.deepEqual(e.position(), heardPosition(ctx), `at ${ctx.currentTime}`);
	}
	const later = ctx.filters.slice(madeBefore);
	assert.ok(later.some((f) => f.value === glassLead));
	assert.ok(!later.some((f) => f.value === presets.chip.lead.lowpassHz));
	const hits = shakers(ctx);
	const first = hits[0] ?? Number.NaN;
	for (const [i, t] of hits.entries())
		assert.ok(near(t, first + i * 2 * stepSeconds(108)), `hit ${i}`);
	e.setPreset('no-such-preset');
	advance(ctx, intervals, 0.5);
	e.stop();
});

test('a tempo change keeps the position, with no jump, gap or repeat', async () => {
	const { ctx, e, intervals } = await setup();
	e.play();
	advance(ctx, intervals, 1.3);
	e.setBpm(124);
	for (let i = 0; i < 30; i++) {
		advance(ctx, intervals, 0.1);
		assert.deepEqual(e.position(), heardPosition(ctx), `at ${ctx.currentTime}`);
	}
	for (const s of ctx.starts) assert.ok(s.t >= s.at - 1e-9);
	const hits = shakers(ctx);
	const slow = 2 * stepSeconds(108);
	const fast = 2 * stepSeconds(124);
	let blends = 0;
	let sawFast = false;
	for (let i = 1; i < hits.length; i++) {
		const gap = (hits[i] ?? 0) - (hits[i - 1] ?? 0);
		assert.ok(gap >= fast - 1e-9 && gap <= slow + 1e-9, `gap ${gap}`);
		if (near(gap, fast)) sawFast = true;
		else if (!near(gap, slow)) blends++;
		if (sawFast) assert.ok(!near(gap, slow), 'slowed down again');
	}
	assert.ok(sawFast);
	assert.ok(blends <= 1);
	e.stop();
});

test('a reward over the music lands on the music’s own swung steps', async () => {
	const { ctx, e, intervals } = await setup();
	e.play();
	advance(ctx, intervals, 0.5);
	const firstHit = shakers(ctx)[0] ?? Number.NaN;
	const now = ctx.currentTime;
	const times = e.reward(8);
	assert.equal(times.length, 8);
	assert.ok((times[0] ?? 0) >= now);
	const stepS = stepSeconds(108);
	const step0 = Math.round(((times[0] ?? 0) - firstHit) / stepS);
	for (const [i, t] of times.entries())
		assert.ok(
			near(t, firstHit + tickToSeconds((step0 + i) * 12, 108, groove.swing)),
			`note ${i}`,
		);
	e.stop();
});

test('a reward after a tempo change still lands on the shaker’s steps', async () => {
	const { ctx, e, intervals } = await setup();
	e.play();
	advance(ctx, intervals, 1);
	e.setBpm(96);
	const times = e.reward(8);
	advance(ctx, intervals, 2);
	const hits = shakers(ctx);
	const onHit = times.filter((t) => hits.some((h) => near(h, t)));
	assert.equal(onHit.length, 4, 'every other note shares a shaker hit');
	for (let i = 1; i < times.length; i++)
		assert.ok((times[i] ?? 0) > (times[i - 1] ?? 0));
	e.stop();
});

test('a reward wraps past the end of the loop', async () => {
	const { ctx, e, intervals } = await setup();
	e.play();
	advance(ctx, intervals, 64 * stepSeconds(108) - 0.2);
	const times = e.reward(8);
	assert.equal(times.length, 8);
	for (let i = 1; i < times.length; i++)
		assert.ok((times[i] ?? 0) > (times[i - 1] ?? 0));
	e.stop();
});

test('with the music stopped, a reward plays the fixed ladder', async () => {
	const { ctx, e } = await setup();
	ctx.currentTime = 5;
	const times = e.reward(3);
	assert.equal(times.length, 3);
	assert.ok((times[0] ?? 0) >= 5);
	for (const [i, t] of times.entries())
		assert.ok(near(t, (times[0] ?? 0) + (i * MUSIC_OFF_STEP_MS) / 1000));
	// Three notes and the doubled last note.
	assert.equal(ctx.starts.filter((s) => s.kind === 'osc').length, 4);
	for (const s of ctx.starts) assert.ok(s.t >= s.at);
});

test('a reward given a delay lands its first note on the step nearest it, then every third step', async () => {
	const { ctx, e, intervals } = await setup();
	e.play();
	advance(ctx, intervals, 0.5);
	const firstHit = shakers(ctx)[0] ?? Number.NaN;
	const now = ctx.currentTime;
	const stepS = stepSeconds(108);
	const times = e.reward(3, { every: 3, afterS: 0.417 });
	assert.equal(times.length, 3);
	const first = times[0] ?? Number.NaN;
	assert.ok(Math.abs(first - (now + 0.417)) <= 0.0695, `first at ${first}`);
	const swung = (k: number) =>
		firstHit + tickToSeconds(k * 12, 108, groove.swing);
	const steps = times.map((t) => Math.round((t - firstHit) / stepS));
	for (const [i, t] of times.entries())
		assert.ok(near(t, swung(steps[i] ?? 0)), `note ${i} on a swung step`);
	const k0 = steps[0] ?? 0;
	for (const k of [k0 - 1, k0 + 1])
		assert.ok(
			Math.abs(swung(k) - (now + 0.417)) >=
				Math.abs(first - (now + 0.417)) - 1e-9,
			`step ${k} is not nearer`,
		);
	for (let i = 1; i < times.length; i++) {
		assert.equal((steps[i] ?? 0) - (steps[i - 1] ?? 0), 3);
		const straight = ((steps[i] ?? 0) - (steps[i - 1] ?? 0)) * stepS;
		assert.ok(Math.abs(straight - 0.4167) < 0.001);
	}
	e.stop();
});

test('a reward given a delay with no music starts at that delay and keeps the engine’s tempo', async () => {
	const { ctx, e } = await setup();
	ctx.currentTime = 5;
	const times = e.reward(3, { every: 3, afterS: 0.417 });
	assert.deepEqual(times, [
		5 + 0.417,
		5 + 0.417 + 3 * stepSeconds(108),
		5 + 0.417 + 2 * 3 * stepSeconds(108),
	]);
	e.setBpm(120);
	ctx.currentTime = 9;
	const faster = e.reward(2, { every: 2, afterS: 0.25 });
	assert.deepEqual(faster, [9 + 0.25, 9 + 0.25 + 2 * stepSeconds(120)]);
	for (const s of ctx.starts) assert.ok(s.t >= s.at);
});

test('a reward works where cancelAndHoldAtTime is missing', async () => {
	const { ctx, e, intervals } = await setup({ cancelAndHold: false });
	e.play();
	advance(ctx, intervals, 0.5);
	e.reward(4);
	assert.ok(ctx.calls.includes('cancelScheduledValues'));
	assert.ok(!ctx.calls.includes('cancelAndHoldAtTime'));
	e.stop();
});

test('muting the drums stops shaker hits from the next window', async () => {
	const { ctx, e, intervals } = await setup();
	e.play();
	advance(ctx, intervals, 1);
	for (const v of ['shaker', 'rim', 'kick'] as const) e.setMuted(v, true);
	const muteAt = ctx.currentTime;
	advance(ctx, intervals, 1);
	const late = shakers(ctx).filter((t) => t > muteAt + 0.3 + 1e-9);
	assert.equal(late.length, 0);
	e.setMuted('shaker', false);
	advance(ctx, intervals, 1);
	assert.ok(shakers(ctx).some((t) => t > muteAt + 1));
	e.stop();
});

test('hiding suspends; showing resumes at the next bar line, one timer', async () => {
	let made = 0;
	const ctx = makeFakeContext();
	const { timers, intervals } = makeTimers();
	const e = new AudioEngine(
		(() => {
			made++;
			return ctx;
		}) as never,
		groove,
		presets,
		'chip',
		timers,
	);
	await e.unlock();
	e.play();
	advance(ctx, intervals, 1); // bar 1, about 7 steps in
	assert.equal(e.position()?.bar, 1);
	e.onHidden();
	e.onHidden();
	assert.equal(intervals.size, 0);
	assert.equal(ctx.calls.filter((c) => c === 'suspend').length, 1);
	assert.equal(e.playing, true);
	const pausedAt = ctx.currentTime;
	const count = ctx.starts.length;
	e.onVisible();
	e.onVisible();
	assert.equal(intervals.size, 1);
	assert.equal(made, 1);
	assert.equal(ctx.calls.filter((c) => c === 'resume').length, 2);
	assert.deepEqual(e.position(), { bar: 2, beat: 1, chord: 'B7b9' });
	advance(ctx, intervals, 0.5);
	const fresh = ctx.starts.slice(count);
	assert.ok(fresh.length > 0);
	for (const s of fresh) assert.ok(s.t >= pausedAt);
	e.stop();
	assert.equal(intervals.size, 0);
});

test('stop while hidden stays stopped when shown; play while hidden waits', async () => {
	const { ctx, e, intervals } = await setup();
	e.play();
	advance(ctx, intervals, 0.5);
	e.onHidden();
	e.stop();
	e.onVisible();
	assert.equal(intervals.size, 0);
	assert.equal(e.playing, false);
	e.onHidden();
	e.play();
	assert.equal(intervals.size, 0);
	assert.deepEqual(e.reward(3), []);
	e.onVisible();
	assert.equal(intervals.size, 1);
	assert.equal(e.position()?.bar, 1);
	e.stop();
});

test('looking further ahead carries the music over timers that fire once a second', async () => {
	const { ctx, e, intervals } = await setup();
	e.play();
	advance(ctx, intervals, 1);
	const reach = () => Math.max(...shakers(ctx)) - ctx.currentTime;
	assert.ok(reach() <= 0.3);
	e.lookAhead(3);
	assert.ok(reach() > 2.5, 'the next seconds are booked at once');
	for (let i = 0; i < 12; i++) {
		ctx.currentTime += 1;
		for (const fn of intervals.values()) fn();
	}
	const late = ctx.starts.filter((s) => s.t < s.at - 1e-9);
	assert.deepEqual(late, []);
	const booked = shakers(ctx).length;
	e.lookAhead(0.3);
	assert.equal(shakers(ctx).length, booked, 'nothing is booked twice');
	advance(ctx, intervals, 6);
	const hits = shakers(ctx).sort((a, b) => a - b);
	const gap = 2 * stepSeconds(e.bpm);
	for (let i = 1; i < hits.length; i++)
		assert.ok(near((hits[i] ?? 0) - (hits[i - 1] ?? 0), gap), `hit ${i}`);
	assert.ok(reach() <= 0.3, 'and it looks near again');
	e.stop();
});

test('a reward while the music is booked far ahead still sounds at once', async () => {
	const { ctx, e, intervals } = await setup();
	e.lookAhead(3);
	e.play();
	advance(ctx, intervals, 2);
	const [first] = e.reward(3);
	assert.ok(first !== undefined && first - ctx.currentTime < 0.35, `${first}`);
	e.stop();
});

test('showing the page wakes a context the browser put to sleep', async () => {
	const { ctx, e, intervals } = await setup();
	e.play();
	advance(ctx, intervals, 0.5);
	ctx.state = 'suspended';
	e.onVisible();
	assert.equal(ctx.state, 'running');
	assert.equal(intervals.size, 1);
	e.stop();
});

test('tempo ignores input that is not a finite number', async () => {
	const { e } = await setup();
	e.setBpm(100);
	for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, -Infinity])
		e.setBpm(bad);
	assert.equal(e.bpm, 100);
});

test('play and reward resume a context that is no longer running', async () => {
	const { ctx, e, intervals } = await setup();
	const resumes = () => ctx.calls.filter((c) => c === 'resume').length;
	ctx.state = 'suspended'; // as iOS leaves it after an app switch
	const r0 = resumes();
	e.play();
	assert.equal(resumes(), r0 + 1);
	assert.equal(intervals.size, 1);
	advance(ctx, intervals, 0.5);
	ctx.state = 'suspended';
	const r1 = resumes();
	assert.equal(e.reward(3).length, 3);
	assert.equal(resumes(), r1 + 1);
	const r2 = resumes();
	e.reward(2);
	assert.equal(resumes(), r2, 'a running context is left alone');
	e.stop();
});

test('a resume refused during play or reward is not an unhandled rejection', async () => {
	const { ctx, e, intervals } = await setup();
	ctx.state = 'suspended';
	ctx.resume = () => Promise.reject(new Error('interrupted'));
	await noUnhandledRejection(() => {
		e.play();
		e.reward(4);
	});
	e.stop();
	e.reward(2);
	assert.equal(intervals.size, 0);
});

test('a refused unlock can be retried, with one context', async () => {
	let made = 0;
	const ctx = makeFakeContext({ failResumes: 1 });
	const e = new AudioEngine(
		(() => {
			made++;
			return ctx;
		}) as never,
		groove,
		presets,
		'chip',
		makeTimers().timers,
	);
	await assert.rejects(e.unlock(), /resume refused/);
	assert.equal(e.unlocked, false);
	e.play();
	assert.equal(e.playing, false);
	await e.unlock();
	assert.equal(e.unlocked, true);
	assert.equal(made, 1);
	assert.equal(ctx.calls.filter((c) => c === 'resume').length, 2);
});

test('the pitches of a reward over the music come from the step it starts on', async () => {
	const { ctx, e, intervals } = await setup();
	e.play();
	const firstHit = shakers(ctx)[0] ?? Number.NaN;
	const stepAt = (k: number) =>
		firstHit + tickToSeconds(k * 12, groove.bpm, groove.swing);
	// On this groove a run started one step early or late often has the same
	// pitches, so these cases are ones where it does not (in either direction),
	// plus runs that end before a chord change and runs that wrap the loop seam.
	const cases = [
		[0, 8],
		[6, 8],
		[11, 3],
		[12, 3],
		[29, 1],
		[30, 1],
		[60, 8],
		[61, 2],
		[63, 8],
		[91, 3],
		[92, 3],
		[126, 8],
	] as const;
	for (const [k, n] of cases) {
		if (k > 0) advance(ctx, intervals, stepAt(k) - 0.04 - ctx.currentTime);
		const made = ctx.oscs.length;
		const times = e.reward(n);
		const freqs = ctx.oscs.slice(made).map((f) => f.value);
		let abs = 0;
		while (abs < 1000 && !near(stepAt(abs), times[0] ?? Number.NaN)) abs++;
		assert.equal(abs, k, `reward at ${ctx.currentTime} starts on step ${abs}`);
		const run = rewardRun(expanded, abs % expanded.totalSteps, n);
		const want = [...run.notes.map((note) => note.midi), run.doubleMidi].map(
			midiToHz,
		);
		assert.deepEqual(freqs, want, `step ${k}`);
	}
	e.stop();
});

/** Records the gain parameter of every gain node the context makes from now on. */
function gainsOf(ctx: FakeContext): { value: number }[] {
	const made: { value: number }[] = [];
	const make = ctx.createGain as () => { gain: { value: number } };
	ctx.createGain = () => {
		const g = make();
		made.push(g.gain);
		return g;
	};
	return made;
}

test('levels set before unlock throw nothing and are applied to the first mix', async () => {
	const ctx = makeFakeContext();
	const gains = gainsOf(ctx);
	const { timers } = makeTimers();
	const e = new AudioEngine(
		(() => ctx) as never,
		groove,
		presets,
		'chip',
		timers,
	);
	assert.doesNotThrow(() => e.setLevels(0.3, 0.7));
	await e.unlock();
	e.play();
	assert.ok(
		gains.some((g) => g.value === 0.3),
		'the music level',
	);
	assert.ok(
		gains.some((g) => g.value === 0.7),
		'the effects level',
	);
});

test('levels apply to the mix that is playing and to every later one', async () => {
	const { ctx, e } = await setup();
	const gains = gainsOf(ctx);
	e.play();
	const targets: number[] = [];
	for (const g of gains) {
		const p = g as unknown as Record<string, unknown>;
		const set = p.setTargetAtTime as (v: number) => unknown;
		p.setTargetAtTime = (v: number) => {
			targets.push(v);
			return set(v);
		};
	}
	e.setLevels(0.4, 0.6);
	assert.ok(targets.includes(0.4), 'the music level glides to its new value');
	assert.ok(targets.includes(0.6), 'the effects level glides to its new value');
	e.stop();
	const later = gainsOf(ctx);
	e.play();
	assert.ok(later.some((g) => g.value === 0.4));
	assert.ok(later.some((g) => g.value === 0.6));
});

test('levels outside 0 to 1 are clamped, and NaN is full level', () => {
	const e = new AudioEngine(
		(() => makeFakeContext()) as never,
		groove,
		presets,
		'chip',
	);
	assert.deepEqual(e.levels, { music: 1, effects: 1 });
	e.setLevels(2, -1);
	assert.deepEqual(e.levels, { music: 1, effects: 0 });
	e.setLevels(-0.5, 3);
	assert.deepEqual(e.levels, { music: 0, effects: 1 });
	e.setLevels(Number.NaN, Number.NaN);
	assert.deepEqual(e.levels, { music: 1, effects: 1 });
});

test('an unlock that is not allowed waits, and a later allowed one settles both', async () => {
	let made = 0;
	const ctx = makeFakeContext({ gesture: true });
	const e = new AudioEngine(
		(() => {
			made++;
			return ctx;
		}) as never,
		groove,
		presets,
		'chip',
		makeTimers().timers,
	);
	let firstDone = false;
	const first = e.unlock().then(() => {
		firstDone = true;
	});
	await new Promise((r) => setImmediate(r));
	assert.equal(firstDone, false);
	assert.equal(e.unlocked, false);
	ctx.allowed = true;
	const second = e.unlock();
	await Promise.all([first, second]);
	assert.equal(firstDone, true);
	assert.equal(e.unlocked, true);
	assert.equal(made, 1);
	assert.equal(ctx.calls.filter((c) => c === 'resume').length, 2);
});
