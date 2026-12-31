import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FLAT, FULL } from '../../src/scene/depth.ts';
import { createFrameBuilder } from '../../src/scene/frame.ts';
import { NONE } from '../../src/scene/layer.ts';
import { bakeLights, lampSpan } from '../../src/scene/lights.ts';
import { createModel, glowOf, type Model } from '../../src/scene/model.ts';
import { poleX } from '../../src/scene/place.ts';
import { renderFrame } from '../../src/scene/reference.ts';
import { scene } from '../../src/theme.ts';
import { fieldsMeta } from '../../themes/rarebit/places/fields/meta.ts';
import { rabbit } from '../../themes/rarebit/rabbit/index.ts';
import { stepUntil, testWorld } from './helpers.ts';
import { loadOracle } from './oracle.ts';

const FRAME = 1000 / 60;
const setup = (vw = 640, vh = 422) => {
	const world = testWorld();
	const model = createModel({
		meta: fieldsMeta,
		actor: rabbit,
		lantern: world.lantern,
		vw,
		vh,
	});
	model.home();
	return { world, model, builder: createFrameBuilder(world, scene, vw, vh) };
};
const run = (model: Model, ms: number) => {
	for (let t = 0; t < ms; t += FRAME) model.step(FRAME);
};

test("the home screen is the sketch's home screen, lanterns and all", () => {
	const { WireDemo } = loadOracle();
	for (const [vw, vh] of [
		[640, 422],
		[480, 300],
		[195, 422],
	] as const) {
		const demo = WireDemo.create(vw, vh);
		demo.S.auto = false;
		const { world, model, builder } = setup(vw, vh);
		let ms = 0;
		for (const at of [600, 1000, 1500, 2400]) {
			while (ms < at) {
				demo.step(FRAME);
				model.step(FRAME);
				ms += FRAME;
			}
			const theirs = demo.render(new Uint8Array(vw * vh * 4));
			const mine = renderFrame(
				world,
				builder.build(model),
				new Uint8Array(vw * vh * 4),
			);
			assert.ok(
				Buffer.from(mine).equals(Buffer.from(theirs)),
				`${vw}x${vh} at ${at} ms`,
			);
		}
	}
});
test('night falls from the home picture to the night, around the rabbit', () => {
	const { world, model, builder } = setup();
	run(model, 600);
	const home = Buffer.from(
		renderFrame(world, builder.build(model), new Uint8Array(640 * 422 * 4)),
	);
	model.begin('standard');
	const first = builder.build(model);
	assert.deepEqual([first.outside, first.circle?.inside], [0, FULL]);
	const firstR4 = first.circle?.r4 ?? 0;
	assert.ok(
		home.equals(
			Buffer.from(renderFrame(world, first, new Uint8Array(640 * 422 * 4))),
		),
	);
	run(model, 500);
	const mid = builder.build(model);
	const cam = Math.round(model.s.cam);
	assert.deepEqual(
		[mid.circle?.x, mid.circle?.y],
		[
			Math.round(model.s.actor.x + 8) - cam,
			Math.round(model.s.actor.y - 12) - builder.vp.vy,
		],
	);
	const midR4 = mid.circle?.r4 ?? 0;
	assert.ok(
		midR4 > 0 && midR4 < firstR4 && firstR4 <= 3700,
		`${midR4} ${firstR4}`,
	);
	run(model, 600);
	const night = builder.build(model);
	assert.deepEqual([night.outside, night.circle, night.fade], [0, null, 256]);
	const hard = setup();
	hard.model.begin('hard');
	run(hard.model, 1100);
	assert.equal(hard.builder.build(hard.model).outside, 3);
});
test('a new stage spreads from the lamp that earned it, and a new stretch opens through a circle', () => {
	const { model, builder } = setup();
	model.begin('standard');
	run(model, 1100);
	model.answer(2);
	stepUntil(model, () => model.s.bloom !== null);
	const first = builder.build(model);
	assert.ok(first.circle);
	const start = { outside: first.outside, ...first.circle };
	assert.deepEqual([start.outside, start.inside], [0, 1]);
	assert.deepEqual(
		[start.x, start.y],
		[poleX(fieldsMeta, 3) + 14 - Math.round(model.s.cam), 195 - builder.vp.vy],
	);
	run(model, 450);
	const grownR4 = builder.build(model).circle?.r4 ?? 0;
	assert.ok(grownR4 > start.r4 && grownR4 <= 3900, `${grownR4} ${start.r4}`);
	run(model, 500);
	const done = builder.build(model);
	assert.deepEqual([done.outside, done.circle], [1, null]);
	const lap = setup();
	lap.model.restore('standard', [8, 7]);
	lap.model.answer(1);
	run(lap.model, 100);
	const closing = lap.builder.build(lap.model);
	assert.deepEqual([closing.outside, closing.circle?.inside], [FLAT, FULL]);
	run(lap.model, 400);
	assert.deepEqual(
		[lap.builder.build(lap.model).outside, lap.builder.build(lap.model).circle],
		[FULL, null],
	);
});
test('lamp light is rewritten only when a lamp changes, and always matches the lamps', () => {
	const { world, model, builder } = setup();
	model.begin('standard');
	run(model, 1100);
	assert.deepEqual(builder.build(model).lightsDirty, [0, 2200]);
	assert.equal(builder.build(model).lightsDirty, null);
	model.answer(1);
	stepUntil(model, () => model.s.lights >= 1);
	assert.deepEqual(builder.build(model).lightsDirty, lampSpan(fieldsMeta, 2));
	assert.equal(builder.build(model).lightsDirty, null);
	model.step(1);
	assert.deepEqual(builder.build(model).lightsDirty, lampSpan(fieldsMeta, 2));
	model.finish();
	run(model, 3000);
	let rewrites = 0;
	for (let i = 0; i < 60; i++) {
		model.step(FRAME);
		if (builder.build(model).lightsDirty) rewrites++;
	}
	assert.ok(rewrites >= 10 && rewrites <= 16, String(rewrites));
	const fresh = testWorld();
	bakeLights(fresh, model.s.lamps, (p) => glowOf(model.s, p), 0, 2200);
	assert.ok(Buffer.from(world.lights.px).equals(Buffer.from(fresh.lights.px)));
});
test('resizing in the middle of a round keeps the lit lamps', () => {
	const { world, model, builder } = setup();
	model.restore('standard', [3, 0, 6]);
	builder.build(model);
	const lights = Buffer.from(world.lights.px);
	assert.ok(lights.some((v) => v !== NONE));
	builder.resize(195, 422);
	model.setView(195, 422);
	const frame = builder.build(model);
	assert.deepEqual(
		[frame.vw, frame.vh, frame.overlay.length, builder.vp.back],
		[195, 422, 195 * 422, 293],
	);
	assert.ok(lights.equals(Buffer.from(world.lights.px)));
	builder.focus(0.8, 150);
	assert.equal(builder.vp.vy, -150);
	assert.equal(builder.build(model, 128).fade, 128);
});
