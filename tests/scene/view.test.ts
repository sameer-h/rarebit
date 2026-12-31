import assert from 'node:assert/strict';
import { test } from 'node:test';
import { offsetsOf, viewOf, viewportOf } from '../../src/scene/view.ts';
import { fieldsMeta } from '../../themes/rarebit/places/fields/meta.ts';
import { loadOracle } from './oracle.ts';

test('a scene pixel is the smallest whole number of device pixels that keeps the view within 640 by 422', () => {
	assert.deepEqual(viewOf(1280, 720), { k: 2, vw: 640, vh: 360 });
	assert.deepEqual(viewOf(2880, 1800), { k: 5, vw: 576, vh: 360 });
	assert.deepEqual(viewOf(1170, 2532), { k: 6, vw: 195, vh: 422 });
	assert.deepEqual(viewOf(640, 1136), { k: 3, vw: 214, vh: 379 });
	assert.deepEqual(viewOf(2532, 1170), { k: 4, vw: 633, vh: 293 });
	assert.deepEqual(viewOf(300, 200), { k: 1, vw: 300, vh: 225 });
	for (const [w, h] of [
		[100, 100],
		[0, 0],
		[Number.NaN, -5],
	] as const)
		assert.deepEqual(viewOf(w, h), { k: 1, vw: 195, vh: 225 });
});
test('the viewport sits where the sketch puts it, and shows sky above the painting only when asked', () => {
	const { Wire } = loadOracle();
	for (const [vw, vh] of [
		[640, 422],
		[480, 300],
		[195, 422],
		[214, 379],
		[576, 360],
		[633, 293],
	] as const)
		assert.deepEqual(viewportOf(fieldsMeta, vw, vh), Wire.frameOf(vw, vh));
	assert.equal(viewportOf(fieldsMeta, 195, 422, 0.7).vy, 0);
	assert.equal(viewportOf(fieldsMeta, 195, 422, 0.7, 150).vy, -119);
	assert.equal(viewportOf(fieldsMeta, 195, 422, 0.9, 150).vy, -150);
});
test('layers slide at their own speeds, and the clouds stop at their edge', () => {
	const vp = viewportOf(fieldsMeta, 640, 422);
	assert.deepEqual(
		[...offsetsOf(fieldsMeta, vp, 1000, 5000, new Int32Array(16))],
		[1600, -376, 1000, 0, 1000, 0, 1000, 0, 300, 0, 40, 0, 78, 0, 0, 0],
	);
	assert.equal(
		offsetsOf(fieldsMeta, vp, 1000, 9e9, new Int32Array(16))[12],
		160,
	);
});
