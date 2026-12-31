import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mountScene } from '../../src/scene/canvas.ts';
import type { World } from '../../src/scene/place.ts';
import { scene } from '../../src/theme.ts';
import { fakeEnv, recordCalls, testModel, testWorld } from './helpers.ts';

test('the canvas appears with its first painted frame, and leaves cleanly', async () => {
	const f = fakeEnv();
	const calls = recordCalls();
	const mount = mountScene(f.env, testModel(), scene, calls);
	f.tick(16);
	assert.deepEqual(
		[f.shows, calls.drawing, f.loads(), f.fits.length],
		[[], [], 1, 1],
	);
	await f.arrive(testWorld());
	assert.deepEqual(f.shows, []);
	f.tick(16);
	f.tick(16);
	assert.deepEqual(
		[f.shows, calls.drawing, f.renderers[0]?.draws],
		[[true], [true], 2],
	);
	mount.unmount();
	assert.deepEqual(
		[f.shows, calls.drawing, f.renderers[0]?.disposed, f.pending()],
		[[true, false], [true, false], 1, false],
	);
});

test('a device that cannot draw downloads nothing, and the lamps still land', async () => {
	const f = fakeEnv({ canDraw: () => false });
	const calls = recordCalls();
	const model = testModel();
	mountScene(f.env, model, scene, calls);
	model.begin('standard');
	model.answer(2);
	for (let i = 0; i < 130; i++) f.tick(1000 / 60);
	assert.deepEqual(
		[f.loads(), f.shows, calls.lands, calls.drawing],
		[0, [], [1, 2], [false]],
	);
});

test('a lost context hides the canvas until it returns, and a draw that throws hides it for good', async () => {
	const f = fakeEnv();
	const calls = recordCalls();
	mountScene(f.env, testModel(), scene, calls);
	await f.arrive(testWorld());
	f.tick(16);
	const r = f.renderers[0];
	assert.ok(r);
	r.lost = true;
	f.tick(16);
	r.lost = false;
	f.tick(16);
	assert.deepEqual(calls.drawing, [true, false, true]);
	r.fail = true;
	f.tick(16);
	f.tick(16);
	assert.deepEqual(
		[calls.drawing, f.pending()],
		[[true, false, true, false], true],
	);
});

test('a place that does not arrive, a renderer that cannot start and a set-up that throws all leave the plain background', async () => {
	for (const world of [null, {} as World]) {
		const f = fakeEnv();
		const calls = recordCalls();
		mountScene(f.env, testModel(), scene, calls);
		await f.arrive(world);
		f.tick(16);
		assert.deepEqual([f.shows, calls.drawing], [[], [false]]);
		for (const r of f.renderers) assert.equal(r.disposed, 1);
	}
	const none = fakeEnv({ renderer: () => null });
	const noneCalls = recordCalls();
	mountScene(none.env, testModel(), scene, noneCalls);
	await none.arrive(testWorld());
	none.tick(16);
	assert.deepEqual(none.shows, []);
	assert.deepEqual(noneCalls.drawing, [false]);
});

test('the page is told once that nothing will be drawn, and is not told while the place is still on its way', async () => {
	const waiting = fakeEnv();
	const waitingCalls = recordCalls();
	mountScene(waiting.env, testModel(), scene, waitingCalls);
	for (let i = 0; i < 30; i++) waiting.tick(16);
	assert.deepEqual(waitingCalls.drawing, []);
	await waiting.arrive(null);
	waiting.tick(16);
	waiting.tick(16);
	assert.deepEqual(waitingCalls.drawing, [false]);
});

test('unmounting before the place arrives makes nothing', async () => {
	const f = fakeEnv();
	mountScene(f.env, testModel(), scene, recordCalls()).unmount();
	await f.arrive(testWorld());
	assert.deepEqual([f.renderers.length, f.pending()], [0, false]);
});

test('a resize always fits the canvas, refits the rest only when the view changed, and a hidden tab rests', async () => {
	const f = fakeEnv();
	mountScene(f.env, testModel(), scene, recordCalls());
	await f.arrive(testWorld());
	f.resize({ k: 2, vw: 640, vh: 360 });
	assert.deepEqual([f.fits.length, f.renderers[0]?.resizes], [2, []]);
	f.resize({ k: 3, vw: 427, vh: 240 });
	assert.deepEqual([f.fits.length, f.renderers[0]?.resizes], [3, [[427, 240]]]);
	f.hide(true);
	assert.equal(f.pending(), false);
	f.hide(false);
	assert.equal(f.pending(), true);
});

test('if stepping the model throws, the loop stops, the canvas hides and the answer is shown whole', async () => {
	const f = fakeEnv();
	const calls = recordCalls();
	const model = testModel();
	model.begin('standard');
	for (let i = 0; i < 70; i++) model.step(1000 / 60);
	let broken = false;
	const step = model.step;
	const wrapped = {
		...model,
		step: (dt: number) => {
			if (broken) throw new Error('bad step');
			return step(dt);
		},
	};
	mountScene(f.env, wrapped, scene, calls);
	await f.arrive(testWorld());
	f.tick(16);
	wrapped.answer(5);
	broken = true;
	f.tick(16);
	assert.deepEqual(
		[calls.drawing, f.pending(), calls.lands.at(-1), model.s.bits],
		[[true, false], false, 5, 5],
	);
});

test('a scene that stays slow is switched off, and the lamps still land', async () => {
	const f = fakeEnv();
	const calls = recordCalls();
	const model = testModel();
	mountScene(f.env, model, scene, calls);
	await f.arrive(testWorld());
	for (let i = 0; i < 302; i++) f.tick(60);
	assert.deepEqual(
		[calls.drawing, f.renderers[0]?.disposed],
		[[true, false], 1],
	);
	const drawn = f.renderers[0]?.draws;
	model.begin('standard');
	model.answer(1);
	for (let i = 0; i < 60; i++) f.tick(40);
	assert.deepEqual([calls.lands, f.renderers[0]?.draws], [[1], drawn]);
});
