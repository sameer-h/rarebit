import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { gunzipSync, gzipSync } from 'node:zlib';
import { NONE } from '../../src/scene/layer.ts';
import { loadPlace, unpackPlace } from '../../src/scene/load.ts';
import { LAYERS } from '../../src/scene/place.ts';
import { scene } from '../../src/theme.ts';
import { fieldsMeta } from '../../themes/rarebit/places/fields/meta.ts';
import { packPlace } from '../../tools/scene/build.ts';
import { testBuilt, testWorld } from './helpers.ts';

test('the packed place is under 200 KB and unpacks to the painted layers', () => {
	const built = testBuilt();
	const { bin, data } = packPlace(built);
	assert.ok(bin.length <= 204_800, String(bin.length));
	const bytes = gunzipSync(bin);
	assert.deepEqual([bytes.length, data.bytes], [3_334_760, 3_334_760]);
	const pixels = unpackPlace(fieldsMeta, data, bytes);
	for (const name of LAYERS) {
		assert.deepEqual(
			[pixels.layers[name].w, pixels.layers[name].h],
			[fieldsMeta.size[name].w, fieldsMeta.size[name].h],
		);
		assert.ok(
			Buffer.from(pixels.layers[name].px).equals(
				Buffer.from(built.painted.layers[name].px),
			),
			name,
		);
	}
	assert.deepEqual([pixels.lights.w, pixels.lights.h], [2200, 422]);
	assert.ok(pixels.lights.px.every((v) => v === NONE));
	assert.throws(
		() => unpackPlace(fieldsMeta, data, bytes.subarray(1)),
		RangeError,
	);
});

test('the data that travels as script is what was built', () => {
	const built = testBuilt();
	const { data } = packPlace(built);
	assert.deepEqual(data.rgb, built.palette.rgb);
	assert.deepEqual(data.slot, built.palette.slot);
	assert.deepEqual(data.ramp, built.palette.ramp);
	assert.deepEqual(data.rampOf, built.palette.rampOf);
	assert.deepEqual(data.lantern, built.palette.lantern);
	assert.deepEqual(data.chimneys, [
		[354, 251],
		[941, 249],
	]);
	assert.deepEqual(data.ground, built.painted.ground);
	assert.deepEqual(data.plans, Array.from(built.plans.tables));
	assert.deepEqual(data.sixteen, built.plans.sixteen);
	assert.deepEqual([data.fill, data.flat], [20, 0]);
	const world = testWorld();
	assert.deepEqual(
		[world.fill, world.flat, world.plans.length, world.palette.rgb.length],
		[20, 0, 3840, 248],
	);
	assert.notEqual(testWorld().lights, world.lights);
});

test('generating writes the place where the theme points', () => {
	const { bin, data } = packPlace(testBuilt());
	assert.ok(
		readFileSync('src/generated/places/fields.bin').equals(Buffer.from(bin)),
	);
	assert.deepEqual(scene.place.data, data);
	assert.equal(scene.place.meta, fieldsMeta);
	assert.match(scene.place.url, /src\/generated\/places\/fields\.bin$/);
	assert.match(
		readFileSync('tools/generate.ts', 'utf8'),
		/from '\.\.\/themes\/rarebit\/theme\.ts'/,
	);
	assert.doesNotMatch(
		readFileSync('tools/generate.ts', 'utf8'),
		/src\/theme\.ts/,
	);
	assert.match(
		readFileSync('package.json', 'utf8'),
		/"test": "node tools\/generate\.ts && node --test/,
	);
});

test('a place that cannot be fetched or unpacked loads as nothing, without throwing', async () => {
	const { bin, data } = packPlace(testBuilt());
	const good = await loadPlace(
		fieldsMeta,
		data,
		'x',
		async () => new Response(bin),
	);
	assert.ok(good);
	assert.ok(
		Buffer.from(good.layers.near.px).equals(
			Buffer.from(testBuilt().painted.layers.near.px),
		),
	);
	const failures: (() => Promise<Response>)[] = [
		async () => {
			throw new Error('offline');
		},
		async () => new Response('no', { status: 404 }),
		async () => new Response(bin.subarray(0, 5000)),
		async () => new Response(gzipSync(new Uint8Array(10))),
		async () => new Response(new Uint8Array(100)),
	];
	for (const get of failures)
		assert.equal(await loadPlace(fieldsMeta, data, 'x', get), null);
});

test('the place is not fetched where it cannot be unpacked', async () => {
	const kept = globalThis.DecompressionStream;
	let fetched = 0;
	try {
		Reflect.deleteProperty(globalThis, 'DecompressionStream');
		const pixels = await loadPlace(
			fieldsMeta,
			packPlace(testBuilt()).data,
			'fields.bin',
			async () => {
				fetched += 1;
				return new Response(new Uint8Array(4));
			},
		);
		assert.deepEqual([pixels, fetched], [null, 0]);
	} finally {
		globalThis.DecompressionStream = kept;
	}
});
