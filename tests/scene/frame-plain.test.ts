import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NONE } from '../../src/scene/layer.ts';
import { cell } from '../../src/scene/math.ts';
import { drawOverlay } from '../../src/scene/overlay.ts';
import { refIndices } from '../../src/scene/reference.ts';
import { offsetsOf, viewportOf } from '../../src/scene/view.ts';
import { fieldsMeta } from '../../themes/rarebit/places/fields/meta.ts';
import { rabbit } from '../../themes/rarebit/rabbit/index.ts';
import { testMoving, testWorld } from './helpers.ts';
import { loadOracle } from './oracle.ts';

const VIEWS = [
	[640, 422],
	[480, 300],
	[195, 422],
	[214, 379],
	[576, 360],
	[633, 293],
] as const;
const MOMENTS = [
	[0, 0, 0, 1],
	[15, 1234, 0.3, 1],
	[333, 9000, 0.5, 3],
	[777, 20_000, 0.77, 6],
	[1037, 31_000, 0.99, 9],
] as const;

test("a full-colour frame with no lamp lit is the sketch's frame, at any size, camera and time", () => {
	const { Wire } = loadOracle();
	const world = testWorld();
	for (const [vw, vh] of VIEWS)
		for (const [cam, t, u, pole] of MOMENTS) {
			const vp = viewportOf(fieldsMeta, vw, vh);
			const moving = testMoving(cam, t, u, pole);
			const offsets = offsetsOf(fieldsMeta, vp, cam, t, new Int32Array(16));
			const overlay = drawOverlay(
				world,
				rabbit,
				vp,
				offsets,
				moving,
				new Uint8Array(vw * vh),
			);
			const idx = new Uint8Array(vw * vh);
			refIndices(world, vp, offsets, overlay, idx, new Uint8Array(vw * vh));
			const theirs = Wire.compose(vp, {
				cam,
				t,
				lamp: () => null,
				glow: () => 1,
				rabbit: moving.actor,
				birds: moving.birds,
				sparks: moving.sparks,
			});
			assert.ok(
				Buffer.from(idx).equals(Buffer.from(theirs)),
				`${vw}x${vh} camera ${cam}`,
			);
		}
});
test('each pixel carries the dither cell of the layer it came from', () => {
	const world = testWorld();
	const vp = viewportOf(fieldsMeta, 480, 300);
	const offsets = offsetsOf(fieldsMeta, vp, 333, 0, new Int32Array(16));
	const overlay = new Uint8Array(480 * 300).fill(NONE);
	overlay[100 * 480 + 200] = 5;
	const idx = new Uint8Array(480 * 300);
	const cells = new Uint8Array(480 * 300);
	refIndices(world, vp, offsets, overlay, idx, cells);
	assert.deepEqual([vp.vy, vp.back], [35, 94]);
	assert.equal(cells[0], cell(94, 35));
	assert.equal(cells[299 * 480], cell(533, 45));
	assert.deepEqual(
		[idx[100 * 480 + 200], cells[100 * 480 + 200]],
		[5, cell(200, 100)],
	);
});
test("above the painted sky the frame shows the sky's darkest colour", () => {
	const world = testWorld();
	const vp = viewportOf(fieldsMeta, 195, 422, 0.9, 150);
	const offsets = offsetsOf(fieldsMeta, vp, 0, 0, new Int32Array(16));
	const idx = new Uint8Array(195 * 422);
	const cells = new Uint8Array(195 * 422);
	refIndices(
		world,
		vp,
		offsets,
		new Uint8Array(195 * 422).fill(NONE),
		idx,
		cells,
	);
	assert.deepEqual(
		[idx[0], cells[0], idx[149 * 195], cells[5 * 195 + 3]],
		[20, cell(0, 0), 20, cell(3, 5)],
	);
	assert.notEqual(world.layers.sky.px[0], NONE);
	assert.equal(idx[150 * 195], world.layers.sky.px[vp.back]);
});
