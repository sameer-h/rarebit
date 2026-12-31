import assert from 'node:assert/strict';
import { test } from 'node:test';
import { poleX } from '../../src/scene/place.ts';
import { fieldsMeta } from '../../themes/rarebit/places/fields/meta.ts';
import {
	paintClouds,
	paintFar,
	paintSky,
} from '../../themes/rarebit/places/fields/paint.ts';
import { testPalette } from './helpers.ts';
import { loadOracle } from './oracle.ts';

test("the fields' measurements are the sketch's, with seventeen poles", () => {
	const { Wire, WireDemo } = loadOracle();
	assert.deepEqual(fieldsMeta.size, {
		sky: { w: 720, h: 422 },
		clouds: { w: 800, h: 244 },
		far: { w: 800, h: 422 },
		mid: { w: 1160, h: 422 },
		near: { w: 2200, h: 422 },
		line: { w: 2200, h: 422 },
		front: { w: 3300, h: 46 },
	});
	assert.deepEqual(
		[
			fieldsMeta.id,
			fieldsMeta.height,
			fieldsMeta.shore,
			fieldsMeta.sun,
			fieldsMeta.backWidth,
			fieldsMeta.span,
			fieldsMeta.arc,
			fieldsMeta.cloudDrift,
		],
		['fields', Wire.H, Wire.SHORE, Wire.SUN, Wire.BACK_W, 16, 30, 0.0016],
	);
	assert.deepEqual(fieldsMeta.poles, {
		x0: 130,
		gap: 120,
		count: 17,
		top: Wire.POLE_TOP,
		arm: Wire.ARM_Y,
	});
	for (let i = 0; i < 14; i++)
		assert.equal(poleX(fieldsMeta, i), Wire.POLE_X(i));
	assert.equal(poleX(fieldsMeta, 16), 2050);
	assert.deepEqual(fieldsMeta.seat, { dx: -5, dy: -2 });
	assert.deepEqual(fieldsMeta.lantern, { dx: 14, dy: 11 });
	assert.deepEqual(fieldsMeta.parallax, {
		clouds: 0.07,
		far: 0.04,
		mid: 0.3,
		front: 1.6,
	});
	assert.deepEqual(fieldsMeta.glitter, { rows: 47, ramp: 'shim' });
	assert.deepEqual(fieldsMeta.smoke, { ramp: 'smoke' });
	assert.deepEqual(fieldsMeta.fireflies, {
		count: 60,
		top: 284,
		band: 70,
		ramp: 'fly',
	});
	assert.deepEqual(fieldsMeta.night.sky, [0.6, 0.34]);
	assert.deepEqual(Object.keys(fieldsMeta.night), [
		'sky',
		'cloud',
		'far',
		'ridge',
		'city',
		'hill',
		'grass',
		'leaf',
		'wood',
		'wall',
		'road',
		'petal',
		'smoke',
		'shim',
	]);
	const demo = WireDemo.create(640, 422);
	assert.deepEqual(
		fieldsMeta.birds,
		demo.S.birds.map((b) => [b.x, b.y, b.home]),
	);
});

test("sky, clouds and far land are the sketch's, pixel for pixel", () => {
	const { Wire } = loadOracle();
	const pal = testPalette();
	for (const [name, paint] of [
		['sky', paintSky],
		['clouds', paintClouds],
		['far', paintFar],
	] as const) {
		const mine = paint(pal);
		const theirs = Wire.WORLD[name];
		assert.deepEqual([mine.w, mine.h], [theirs.w, theirs.h], name);
		assert.ok(Buffer.from(mine.px).equals(Buffer.from(theirs.px)), name);
	}
});
