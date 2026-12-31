import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createFrameBuilder } from '../../src/scene/frame.ts';
import { createModel } from '../../src/scene/model.ts';
import { MOMENTS } from '../../src/scene/moments.ts';
import { renderFrame } from '../../src/scene/reference.ts';
import { scene } from '../../src/theme.ts';
import { fieldsMeta } from '../../themes/rarebit/places/fields/meta.ts';
import { rabbit } from '../../themes/rarebit/rabbit/index.ts';
import { testWorld } from './helpers.ts';

const recorded = JSON.parse(
	readFileSync('tests/fixtures/scene/frames.json', 'utf8'),
) as Record<string, string>;

test('every reference picture is still exactly the picture that was recorded', () => {
	assert.equal(new Set(MOMENTS.map((m) => m.name)).size, MOMENTS.length);
	assert.deepEqual(
		Object.keys(recorded).sort(),
		MOMENTS.map((m) => m.name).sort(),
	);
	assert.ok(MOMENTS.length >= 18);
	for (const moment of MOMENTS) {
		const world = testWorld();
		const model = createModel({
			meta: fieldsMeta,
			actor: rabbit,
			lantern: world.lantern,
			vw: moment.vw,
			vh: moment.vh,
		});
		const builder = createFrameBuilder(world, scene, moment.vw, moment.vh);
		if (moment.poleAt !== undefined)
			builder.focus(moment.poleAt, moment.above ?? 0);
		moment.play(model);
		const rgba = renderFrame(
			world,
			builder.build(model),
			new Uint8Array(moment.vw * moment.vh * 4),
		);
		assert.equal(
			createHash('sha256').update(rgba).digest('hex'),
			recorded[moment.name],
			moment.name,
		);
	}
});
test('the pictures cover every stage in both rounds', () => {
	const names = MOMENTS.map((m) => m.name);
	for (const name of [
		'home',
		'home-phone',
		'nightfall',
		'night-two',
		'night-four',
		'sixteen',
		'full',
		'mid-hop',
		'spreading',
		'lit-line',
		'hard-two',
		'hard-four',
		'second-stretch-closing',
		'second-stretch',
		'restored',
		'reduced',
		'phone-night',
		'phone-low',
	])
		assert.ok(names.includes(name), name);
	assert.match(
		readFileSync('package.json', 'utf8'),
		/"stills": "node tools\/generate\.ts && node tools\/scene\/stills\.ts"/,
	);
});
