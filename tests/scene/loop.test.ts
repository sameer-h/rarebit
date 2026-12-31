import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	createLoop,
	guardedDraw,
	type LoopDeps,
	type LoopParts,
} from '../../src/scene/loop.ts';
import { testModel } from './helpers.ts';

const FRAME = 1000 / 60;
function harness() {
	let now = 0;
	let next: (() => void) | null = null;
	let asked = 0;
	const cancelled: number[] = [];
	const deps: LoopDeps = {
		now: () => now,
		request: (tick) => {
			next = tick;
			asked += 1;
			return asked;
		},
		cancel: (id) => {
			cancelled.push(id);
			next = null;
		},
	};
	const advance = (ms: number) => {
		now += ms;
		const tick = next;
		next = null;
		tick?.();
	};
	const model = testModel();
	model.begin('standard');
	const lands: number[] = [];
	const parts: LoopParts = {
		model,
		draw: null,
		onLand: (lit) => lands.push(lit),
	};
	return {
		deps,
		advance,
		model,
		lands,
		parts,
		cancelled,
		sleep: (ms: number) => {
			now += ms;
		},
		pending: () => next !== null,
		loop: createLoop(deps, parts),
	};
}

test('with nothing to draw on, the loop still runs the round and reports each lamp once', () => {
	const h = harness();
	h.loop.start();
	assert.equal(h.loop.running, true);
	for (let i = 0; i < 66; i++) h.advance(FRAME);
	h.model.answer(3);
	for (let i = 0; i < 90; i++) h.advance(FRAME);
	assert.deepEqual(h.lands, [1, 2, 3]);
});
test('drawing starts when a renderer arrives and stops for good when it throws, while the round carries on', () => {
	const h = harness();
	let draws = 0;
	h.loop.start();
	for (let i = 0; i < 66; i++) h.advance(FRAME);
	h.parts.draw = () => {
		draws += 1;
	};
	h.advance(FRAME);
	assert.equal(draws, 1);
	h.parts.draw = () => {
		throw new Error('context lost');
	};
	h.advance(FRAME);
	assert.equal(h.parts.draw, null);
	h.model.answer(2);
	for (let i = 0; i < 60; i++) h.advance(FRAME);
	assert.deepEqual(h.lands, [1, 2]);
	assert.equal(draws, 1);
});
test('stopping cancels the next frame, and a tab that slept comes back with the run already over', () => {
	const h = harness();
	h.loop.start();
	h.loop.start();
	for (let i = 0; i < 66; i++) h.advance(FRAME);
	h.model.answer(8);
	for (let i = 0; i < 20; i++) h.advance(FRAME);
	assert.deepEqual(h.lands, [1]);
	h.loop.stop();
	assert.deepEqual(
		[h.loop.running, h.pending(), h.cancelled.length],
		[false, false, 1],
	);
	h.sleep(60_000);
	h.loop.start();
	h.advance(FRAME);
	assert.deepEqual(
		[h.lands.at(-1), h.model.s.bits, h.model.running()],
		[8, 8, false],
	);
	assert.equal(h.lands.length, 2);
});
test('each frame reports the time it took and the time since the frame before, and a restart is not a slow frame', () => {
	const h = harness();
	const frames: number[][] = [];
	h.parts.draw = () => h.sleep(3);
	h.parts.onFrame = (work, gap) => frames.push([work, gap]);
	h.loop.start();
	h.advance(33);
	h.advance(30);
	h.advance(30);
	assert.deepEqual(frames, [
		[3, 0],
		[3, 33],
		[3, 33],
	]);
	h.loop.stop();
	h.sleep(5000);
	h.loop.start();
	h.advance(30);
	h.advance(30);
	assert.deepEqual(frames.slice(3), [
		[3, 0],
		[3, 33],
	]);
});
test('the canvas is shown only while frames are really being drawn', () => {
	const h = harness();
	const shows: boolean[] = [];
	let lost = false;
	let broken = false;
	let paints = 0;
	h.parts.draw = guardedDraw(
		() => {
			if (broken) throw new Error('cannot draw');
			paints += 1;
		},
		() => lost,
		(on) => shows.push(on),
	);
	h.loop.start();
	h.advance(FRAME);
	h.advance(FRAME);
	assert.deepEqual([shows, paints], [[true], 2]);
	lost = true;
	h.advance(FRAME);
	h.advance(FRAME);
	assert.deepEqual([shows, paints], [[true, false], 2]);
	lost = false;
	h.advance(FRAME);
	assert.deepEqual([shows, paints], [[true, false, true], 3]);
	broken = true;
	h.advance(FRAME);
	assert.deepEqual(shows, [true, false, true, false]);
	assert.equal(h.parts.draw, null);
	h.model.answer(2);
	for (let i = 0; i < 126; i++) h.advance(FRAME);
	assert.deepEqual(h.lands, [1, 2]);
});
test('a page callback that throws does not stop the loop, and a model that throws stops it and says so once', () => {
	const h = harness();
	let frames = 0;
	h.parts.onFrame = () => {
		frames += 1;
		throw new Error('page');
	};
	h.loop.start();
	h.advance(FRAME);
	h.advance(FRAME);
	assert.deepEqual([frames, h.pending()], [2, true]);
	let dead = 0;
	h.parts.onDead = () => {
		dead += 1;
	};
	h.parts.model = {
		...h.model,
		step: () => {
			throw new Error('model');
		},
	};
	h.advance(FRAME);
	assert.deepEqual([dead, h.loop.running, h.pending()], [1, false, false]);
	h.loop.start();
	assert.equal(h.pending(), false);
});
