import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createModel, glowOf, hopMsOf } from '../../src/scene/model.ts';
import { fieldsMeta } from '../../themes/rarebit/places/fields/meta.ts';
import { rabbit } from '../../themes/rarebit/rabbit/index.ts';
import { stepUntil, testWorld } from './helpers.ts';
import { loadOracle } from './oracle.ts';

const FRAME = 1000 / 60;
const make = (vw: number, vh: number) =>
	createModel({
		meta: fieldsMeta,
		actor: rabbit,
		lantern: testWorld().lantern,
		vw,
		vh,
	});

test('a run plays as the sketch plays it: hops, lamps, sparks, birds, camera and the spreading colour', () => {
	const { WireDemo } = loadOracle();
	const scripts = [
		{
			vw: 640,
			vh: 422,
			presses: [
				[90, 2],
				[330, 1],
				[460, 4],
			],
			pole: 8,
			stage: 2,
		},
		{
			vw: 195,
			vh: 422,
			presses: [
				[30, 3],
				[280, 2],
				[420, 6],
			],
			pole: 12,
			stage: 3,
		},
	] as const;
	for (const { vw, vh, presses, pole, stage } of scripts) {
		const demo = WireDemo.create(vw, vh);
		demo.S.auto = false;
		const model = make(vw, vh);
		model.home();
		for (let f = 0; f < 900; f++) {
			for (const [at, bits] of presses)
				if (at === f) {
					assert.equal(demo.press(bits), true);
					if (model.s.mode === 'home') model.begin('standard');
					model.answer(bits);
				}
			demo.step(FRAME);
			model.step(FRAME);
			const s = model.s;
			const d = demo.S;
			const at = `${vw}x${vh} frame ${f}`;
			assert.deepEqual(
				[s.t, s.mode, s.pole, s.bits, s.lights, s.hopMs, s.cam, s.stage],
				[d.t, d.mode, d.pole, d.bits, d.lights, d.hopMs, d.cam, d.depth],
				at,
			);
			assert.deepEqual(
				[s.dusk, s.bloom, s.hop, s.queue, s.settle],
				[d.dusk, d.bloom, d.hop, d.queue, d.settle],
				at,
			);
			assert.deepEqual(
				[s.lamps.slice(0, 14), s.litAt.slice(0, 14)],
				[d.lamps, d.litAt],
				at,
			);
			assert.deepEqual(
				[s.actor, s.sparks, s.birds],
				[d.rabbit, d.sparks, d.birds],
				at,
			);
		}
		assert.deepEqual(
			[model.s.pole, model.s.stage, model.running()],
			[pole, stage, false],
		);
	}
});
test('the model reports each lamp as it lights', () => {
	const model = make(640, 422);
	model.home();
	assert.deepEqual(
		[
			model.s.mode,
			model.s.stage,
			model.s.pole,
			model.s.bits,
			model.s.actor.x,
			model.s.actor.y,
			model.s.cam,
		],
		['home', 3, 1, 0, 245, 174, 245 - 0.36 * 640],
	);
	model.begin('standard');
	model.answer(3);
	assert.equal(model.running(), true);
	const litAt: number[] = [];
	for (let ms = 1; ms <= 2400; ms++) if (model.step(1) > 0) litAt.push(ms);
	assert.equal(litAt.length, 3);
	assert.deepEqual(
		litAt.map((ms) => Math.round((ms - 1000) / 417)),
		[1, 2, 3],
	);
	assert.deepEqual(
		[model.s.lights, model.s.bits, model.running()],
		[3, 3, false],
	);
	assert.deepEqual(model.s.lamps.slice(0, 6), [null, null, 0, 1, 2, null]);
});
test('a hop lasts 417 or 278 ms in the standard round and 375 or 250 ms in the hard round', () => {
	assert.deepEqual(
		[1, 5, 6, 8].map((n) => hopMsOf('standard', n)),
		[417, 417, 278, 278],
	);
	assert.deepEqual(
		[1, 5, 6, 8].map((n) => hopMsOf('hard', n)),
		[375, 375, 250, 250],
	);
});
test('a lamp flares as it lights, then settles to a flicker that steps fifteen times a second', () => {
	const model = make(640, 422);
	model.home();
	model.begin('standard');
	model.answer(1);
	stepUntil(model, () => model.s.lights >= 1);
	const lit = model.s.litAt[2] ?? 0;
	assert.equal(model.s.t, lit);
	assert.equal(glowOf(model.s, 2), 0.25);
	for (let ms = 0; ms < 45; ms++) model.step(1);
	assert.ok(Math.abs(glowOf(model.s, 2) - 0.9) < 1e-9);
	for (let ms = 45; ms < 420; ms++) model.step(1);
	const seen = new Set<number>();
	for (let ms = 0; ms < 1000; ms++) {
		model.step(1);
		const g = glowOf(model.s, 2);
		assert.ok(g > 0.91 && g < 1.09, String(g));
		seen.add(g);
	}
	assert.ok(seen.size >= 10 && seen.size <= 16, String(seen.size));
});
test('fifteen bits reach the last pole of the fields, and the next answer starts a second stretch', () => {
	const model = make(640, 422);
	model.home();
	model.begin('standard');
	for (let i = 0; i < 66; i++) model.step(FRAME);
	let lit = 0;
	for (const bits of [8, 7]) {
		model.answer(bits);
		for (let i = 0; i < 200; i++) lit += model.step(FRAME);
	}
	assert.deepEqual(
		[lit, model.s.bits, model.s.pole, model.running()],
		[15, 15, 16, false],
	);
	assert.deepEqual(
		model.s.lamps.slice(2),
		[0, 1, 2, 3, 4, 5, 6, 7, 0, 1, 2, 3, 4, 5, 6],
	);
	assert.equal(model.s.lamps.length, 17);
	model.answer(3);
	for (let i = 0; i < 200; i++) lit += model.step(FRAME);
	assert.deepEqual(
		[lit, model.s.bits, model.s.lap, model.s.pole, model.s.lamps.length],
		[18, 18, 1, 3, 17],
	);
});
