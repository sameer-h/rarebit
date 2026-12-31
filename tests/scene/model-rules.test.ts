import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Round } from '../../src/core/types.ts';
import {
	createModel,
	glowOf,
	lapOf,
	type Model,
	poleOf,
} from '../../src/scene/model.ts';
import { poleX } from '../../src/scene/place.ts';
import { fieldsMeta } from '../../themes/rarebit/places/fields/meta.ts';
import { rabbit } from '../../themes/rarebit/rabbit/index.ts';
import { stepUntil, testWorld } from './helpers.ts';

const make = (vw = 640, vh = 422) =>
	createModel({
		meta: fieldsMeta,
		actor: rabbit,
		lantern: testWorld().lantern,
		vw,
		vh,
	});
const play = (m: Model, ms: number, dt = 1000 / 60) => {
	let lit = 0;
	for (let t = 0; t < ms; t += dt) lit += m.step(dt);
	return lit;
};
const started = (round: Round = 'standard') => {
	const m = make();
	m.home();
	m.begin(round);
	play(m, 1100);
	return m;
};
const seat = (pole: number) => poleX(fieldsMeta, pole) - 5;

test('the hard round hops faster, and an eight-bit run takes 2.2 seconds', () => {
	const hard = started('hard');
	hard.answer(6);
	assert.equal(hard.s.hopMs, 250);
	const m = started();
	m.answer(8);
	const ms = stepUntil(m, () => m.s.lights >= 8);
	assert.ok(ms >= 2223 && ms <= 2225, String(ms));
});
test('a bit count that is not a whole number from 1 to 8 is ignored', () => {
	const m = started();
	for (const n of [0, -1, 9, 2.5, Number.NaN, Number.POSITIVE_INFINITY]) {
		m.answer(n);
		assert.equal(m.running(), false, String(n));
	}
	assert.equal(play(m, 3000), 0);
	assert.deepEqual([m.s.bits, m.s.pole], [0, 1]);
});
test('finishing a run puts everything in its end state at once', () => {
	const m = started();
	m.answer(6);
	play(m, 400);
	assert.equal(m.s.lights, 1);
	assert.equal(m.finish(), 5);
	assert.deepEqual(
		[m.s.bits, m.s.pole, m.s.lights, m.running()],
		[6, 7, 6, false],
	);
	assert.deepEqual(m.s.lamps.slice(2, 8), [0, 1, 2, 3, 4, 5]);
	assert.deepEqual(
		[m.s.stage, m.s.bloom, m.s.hop, m.s.queue.length, m.s.settle],
		[2, null, null, 0, null],
	);
	assert.deepEqual([m.s.actor.x, m.s.actor.y], [seat(7), 174]);
	assert.equal(m.s.sparks.length, 14);
	for (const p of [3, 7])
		assert.ok(glowOf(m.s, p) > 0.9 && glowOf(m.s, p) < 1.1);
	assert.equal(m.finish(), 0);
	assert.equal(play(m, 2000), 0);
});
test('an answer given while the rabbit is still running finishes that run first', () => {
	const m = started();
	m.answer(2);
	play(m, 100);
	m.answer(3);
	assert.deepEqual([m.s.bits, m.s.pole, m.s.lights], [2, 3, 0]);
	assert.equal(play(m, 3 * 417 + 50), 3);
	assert.deepEqual([m.s.bits, m.s.pole], [5, 6]);
});
test('a long gap between frames ends the run instead of replaying it', () => {
	const m = started();
	m.answer(8);
	play(m, 300);
	assert.equal(m.step(60_000), 7);
	assert.deepEqual(
		[m.s.bits, m.s.pole, m.s.lights, m.s.stage, m.running()],
		[8, 9, 8, 3, false],
	);
	assert.deepEqual(
		[m.s.bloom, m.s.dusk, m.s.hop, m.s.settle],
		[null, null, null, null],
	);
	assert.ok(Math.abs(m.s.cam - (seat(9) - 0.36 * 640)) < 1e-9);
	assert.equal(m.step(60_000), 0);
	const n = make();
	n.home();
	n.begin('standard');
	n.answer(2);
	assert.equal(n.step(5000), 2);
	assert.deepEqual([n.s.dusk, n.s.stage, n.s.bits], [null, 1, 2]);
	assert.equal(n.step(Number.NaN), 0);
	assert.equal(n.step(-50), 0);
	assert.ok(Number.isFinite(n.s.t) && Number.isFinite(n.s.cam));
});
test('changing the view in the middle of a hop keeps the run', () => {
	const m = started();
	m.answer(4);
	play(m, 500);
	const before = {
		bits: m.s.bits,
		pole: m.s.pole,
		lamps: [...m.s.lamps],
		hop: { ...m.s.hop },
		stage: m.s.stage,
	};
	m.setView(195, 422);
	assert.deepEqual(
		{
			bits: m.s.bits,
			pole: m.s.pole,
			lamps: [...m.s.lamps],
			hop: { ...m.s.hop },
			stage: m.s.stage,
		},
		before,
	);
	assert.equal(play(m, 4 * 417), 3);
	play(m, 2000);
	assert.ok(Math.abs(m.s.cam - (seat(5) - 0.36 * 195)) < 1e-9);
	m.setView(Number.NaN, -5);
	assert.equal(play(m, 500), 0);
	assert.ok(Math.abs(m.s.cam - (seat(5) - 0.36 * 195)) < 1e-9);
});
test('with reduced motion nothing travels, but the lamps still light one after another on time', () => {
	const m = make();
	m.setReduced(true);
	m.home();
	m.begin('standard');
	assert.deepEqual([m.s.dusk, m.s.stage], [null, 0]);
	m.answer(3);
	const litAt: number[] = [];
	const seats = new Set<number>();
	for (let ms = 1; ms <= 3 * 417 + 20; ms++) {
		if (m.step(1) > 0) litAt.push(ms);
		seats.add(m.s.actor.x);
		assert.equal(m.s.actor.y, 174);
		assert.ok(Math.abs(m.s.cam - Math.max(0, m.s.actor.x - 0.36 * 640)) < 1e-9);
	}
	assert.deepEqual(
		litAt.map((ms) => Math.round(ms / 417)),
		[1, 2, 3],
	);
	assert.deepEqual([...seats], [seat(1), seat(2), seat(3), seat(4)]);
	assert.deepEqual([m.s.sparks.length, m.s.bloom, m.s.stage], [0, null, 1]);
	assert.ok(m.s.birds.every((b) => !b.fly));
	const n = started();
	n.answer(4);
	play(n, 500);
	n.setReduced(true);
	assert.equal((n.s.actor.x - seat(1)) % 120, 0);
	assert.equal(play(n, 4 * 417), 3);
	assert.deepEqual([n.s.bits, n.s.actor.x], [4, seat(5)]);
});
test('a restored round shows its lamps, colours and stage with nothing moving', () => {
	const m = make();
	m.restore('hard', [3, 0, 6]);
	assert.deepEqual(
		[m.s.mode, m.s.round, m.s.bits, m.s.pole, m.s.lap, m.s.stage, m.running()],
		['play', 'hard', 9, 10, 0, 3, false],
	);
	assert.deepEqual(m.s.lamps.slice(0, 12), [
		null,
		null,
		0,
		1,
		2,
		0,
		1,
		2,
		3,
		4,
		5,
		null,
	]);
	assert.deepEqual(
		[m.s.dusk, m.s.bloom, m.s.hop, m.s.settle, m.s.sparks.length],
		[null, null, null, null, 0],
	);
	assert.deepEqual([m.s.actor.x, m.s.actor.y], [seat(10), 174]);
	assert.ok(Math.abs(m.s.cam - (seat(10) - 0.36 * 640)) < 1e-9);
	assert.ok(m.s.birds.every((b) => b.x - 64 >= m.s.actor.x));
	assert.equal(play(m, 1000), 0);
	for (const p of [2, 5, 10])
		assert.ok(glowOf(m.s, p) > 0.9 && glowOf(m.s, p) < 1.1);
	const j = make();
	j.restore('standard', [8, 8, 8, 8, 8, 8, 8, Number.NaN, -3, 2.5]);
	assert.deepEqual([j.s.bits, j.s.lap, j.s.pole, j.s.lamps[1]], [48, 3, 1, 7]);
	assert.equal(j.s.lamps.filter((v) => v !== null).length, 1);
	j.home();
	assert.deepEqual(
		[
			j.s.mode,
			j.s.bits,
			j.s.lap,
			j.s.pole,
			j.s.stage,
			j.s.lamps.every((v) => v === null),
		],
		['home', 0, 0, 1, 3, true],
	);
});
test('the sixteenth bit starts a second stretch of line through a closing and opening circle', () => {
	assert.deepEqual(
		[0, 15, 16, 31, 32, 48].map((b) => [
			lapOf(fieldsMeta, b),
			poleOf(fieldsMeta, b),
		]),
		[
			[0, 1],
			[0, 16],
			[1, 1],
			[1, 16],
			[2, 1],
			[3, 1],
		],
	);
	const m = make();
	m.restore('standard', [8, 7]);
	assert.deepEqual([m.s.pole, m.s.lap], [16, 0]);
	m.answer(2);
	let lit = 0;
	const seen: number[] = [];
	for (let ms = 0; ms < 417; ms++) {
		lit += m.step(1);
		if (m.s.iris) seen.push(m.s.iris.u);
	}
	assert.ok(
		seen.length > 300 &&
			seen.every(
				(u, i) => u >= 0 && u <= 1 && (i === 0 || u >= (seen[i - 1] ?? 0)),
			),
	);
	assert.deepEqual(
		[lit, m.s.bits, m.s.lap, m.s.pole, m.s.iris],
		[1, 16, 1, 1, null],
	);
	assert.deepEqual(m.s.lamps.slice(0, 3), [null, 0, null]);
	assert.equal(m.s.actor.x, seat(1));
	assert.equal(play(m, 417 + 50), 1);
	assert.deepEqual([m.s.bits, m.s.pole, m.s.lamps[2]], [17, 2, 1]);
	const all = started();
	for (let i = 0; i < 6; i++) {
		all.answer(8);
		for (let ms = 0; ms < 8 * 278 + 600; ms++) {
			all.step(1);
			assert.ok(
				all.s.pole >= 1 &&
					all.s.pole <= 16 &&
					all.s.actor.x < poleX(fieldsMeta, 16) + 120,
			);
		}
	}
	assert.deepEqual(
		[all.s.bits, all.s.lap, all.s.pole, all.s.stage],
		[48, 3, 1, 3],
	);
	all.answer(1);
	assert.equal(play(all, 1000), 0);
	const r = make();
	r.setReduced(true);
	r.restore('standard', [8, 7]);
	r.answer(1);
	let sawIris = false;
	for (let ms = 0; ms < 500; ms++) {
		r.step(1);
		sawIris ||= r.s.iris !== null;
	}
	assert.deepEqual(
		[sawIris, r.s.lap, r.s.pole, r.s.actor.x],
		[false, 1, 1, seat(1)],
	);
});
test('a test that waits for something that never happens fails instead of hanging', () => {
	const m = make(640, 422);
	m.home();
	assert.throws(() => stepUntil(m, () => false, 50), /50/);
	assert.equal(
		stepUntil(m, () => m.s.t >= 60),
		10,
	);
});
test('an answer says how long until its first lamp lights', () => {
	assert.equal(started().answer(3), 417);
	assert.equal(started().answer(6), 278);
	assert.equal(started('hard').answer(5), 375);
	assert.equal(started('hard').answer(8), 250);
	const dusk = make();
	dusk.home();
	dusk.begin('standard');
	play(dusk, 400, 1);
	assert.equal(dusk.answer(2), 600 + 417);
	assert.equal(dusk.answer(0), 0);
	assert.equal(make().answer(Number.NaN), 0);
});

test('an answer with no round begun does nothing', () => {
	const m = make();
	m.home();
	assert.equal(m.answer(3), 0);
	play(m, 2000);
	assert.deepEqual([m.s.mode, m.s.bits, m.running()], ['home', 0, false]);
});
