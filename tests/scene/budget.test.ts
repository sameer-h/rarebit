import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createFrameBuilder } from '../../src/scene/frame.ts';
import { createModel } from '../../src/scene/model.ts';
import { scene } from '../../src/theme.ts';
import { fieldsMeta } from '../../themes/rarebit/places/fields/meta.ts';
import { rabbit } from '../../themes/rarebit/rabbit/index.ts';
import { testWorld } from './helpers.ts';

const SHARED_MACHINE = process.env.CI !== undefined;
const LIMIT_MS = SHARED_MACHINE ? 10 : 5;

test("a busy frame costs the processor well under a frame's time", () => {
	const world = testWorld();
	const model = createModel({
		meta: fieldsMeta,
		actor: rabbit,
		lantern: world.lantern,
		vw: 640,
		vh: 422,
	});
	const builder = createFrameBuilder(world, scene, 640, 422);
	model.home();
	model.begin('standard');
	for (let i = 0; i < 66; i++) model.step(1000 / 60);
	builder.build(model);
	let best = Number.POSITIVE_INFINITY;
	for (let batch = 0; batch < 4; batch++) {
		const before = process.cpuUsage();
		model.answer(8);
		for (let frame = 0; frame < 150; frame++) {
			model.step(1000 / 60);
			builder.build(model);
		}
		const used = process.cpuUsage(before);
		best = Math.min(best, (used.user + used.system) / 1000 / 150);
	}
	assert.ok(
		best < LIMIT_MS,
		`${best.toFixed(2)} ms of processor time a frame in the fastest of four runs, over ${LIMIT_MS}`,
	);
	assert.equal(model.s.bits, 32);
});
