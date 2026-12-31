import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	Scheduler,
	stepSeconds,
	type TickWindow,
	tickToSeconds,
} from '../../src/audio/scheduler.ts';

test('timing', () => {
	assert.ok(Math.abs(stepSeconds(108) - 60 / 108 / 4) < 1e-12);
	assert.equal(tickToSeconds(0, 108, 0.5), 0);
	assert.ok(Math.abs(tickToSeconds(12, 108, 0.5) - 0.1388889) < 1e-6);
	assert.ok(Math.abs(tickToSeconds(12, 108, 0.53) - 0.1472222) < 1e-6); // odd steps are delayed
	assert.ok(Math.abs(tickToSeconds(24, 108, 0.53) - 0.2777778) < 1e-6); // even steps are not
});

test('windows are contiguous, never repeated, even after a stall', () => {
	let now = 0;
	const seen: TickWindow[] = [];
	const s = new Scheduler({
		now: () => now,
		bpm: 108,
		loopTicks: 64 * 12,
		onWindow: (w) => seen.push(w),
	});
	s.start(0);
	for (const t of [0, 0.025, 0.05, 0.3, 0.325, 0.6]) {
		now = t;
		s.pump();
	} // 250 ms stalls included
	for (let i = 1; i < seen.length; i++)
		assert.equal(seen[i]?.fromTick, seen[i - 1]?.toTick);
	assert.equal(seen[0]?.fromTick, 0);
	const last = seen.at(-1);
	assert.ok(last);
	const coveredS = tickToSeconds(last.toTick, 108, 0.5);
	assert.ok(
		coveredS >= 0.6 + 0.3 - stepSeconds(108) / 12 &&
			coveredS <= 0.6 + 0.3 + 1e-9,
	);
});

test('nothing is scheduled in the past after a stall longer than the lookahead', () => {
	let now = 0;
	const starts: number[] = [];
	const s = new Scheduler({
		now: () => now,
		bpm: 108,
		loopTicks: 64 * 12,
		onWindow: (w, at) => starts.push(at(w.fromTick) - now),
	});
	s.start(0);
	s.pump();
	now = 1.0;
	s.pump();
	assert.ok(starts.every((d) => d >= -1e-9));
});

test('a tempo change keeps the time of the next unscheduled tick', () => {
	let now = 0;
	const seen: { w: TickWindow; at: (tick: number) => number }[] = [];
	const s = new Scheduler({
		now: () => now,
		bpm: 108,
		loopTicks: 64 * 12,
		onWindow: (w, at) => seen.push({ w, at }),
	});
	s.start(0);
	s.pump();
	const first = seen[0];
	assert.ok(first);
	const boundary = first.w.toTick;
	const before = s.timeOfTick(boundary);
	s.setBpm(120);
	assert.equal(s.bpm, 120);
	assert.ok(Math.abs(s.timeOfTick(boundary) - before) < 1e-12);
	now = 0.2;
	s.pump();
	const second = seen[1];
	assert.ok(second);
	assert.equal(second.w.fromTick, boundary);
	assert.ok(Math.abs(second.at(boundary) - before) < 1e-12);
	const tickS = stepSeconds(120) / 12;
	assert.ok(
		Math.abs(second.at(boundary + 12) - second.at(boundary) - 12 * tickS) <
			1e-12,
	);
	// Ticks already handed out keep the old tempo.
	assert.ok(Math.abs(s.timeOfTick(12) - stepSeconds(108)) < 1e-12);
	assert.equal(s.bpmAt(12), 108);
	assert.equal(s.bpmAt(boundary), 120);
});

test('tickAt inverts timeOfTick on both sides of a tempo change', () => {
	let now = 0;
	const s = new Scheduler({
		now: () => now,
		bpm: 108,
		loopTicks: 64 * 12,
		onWindow: () => {},
	});
	s.start(0.5);
	s.pump();
	s.setBpm(92);
	now = 0.4;
	s.pump();
	for (const tick of [0, 7, 30, 61, 90, 150, 400]) {
		assert.ok(Math.abs(s.tickAt(s.timeOfTick(tick)) - tick) < 1e-9, `${tick}`);
	}
	assert.ok(s.tickAt(0.4) < 0);
});

test('start can begin at any tick', () => {
	let now = 1;
	const seen: TickWindow[] = [];
	const s = new Scheduler({
		now: () => now,
		bpm: 108,
		loopTicks: 64 * 12,
		onWindow: (w) => seen.push(w),
	});
	s.start(1.05, 192);
	assert.ok(Math.abs(s.timeOfTick(192) - 1.05) < 1e-12);
	s.pump();
	now = 1.1;
	s.pump();
	assert.equal(seen[0]?.fromTick, 192);
	assert.equal(seen[1]?.fromTick, seen[0]?.toTick);
});
