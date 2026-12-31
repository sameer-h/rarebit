import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NONE } from '../../src/scene/layer.ts';
import { bakeLights, lampSpan } from '../../src/scene/lights.ts';
import { drawOverlay } from '../../src/scene/overlay.ts';
import { refIndices } from '../../src/scene/reference.ts';
import { offsetsOf, viewportOf } from '../../src/scene/view.ts';
import { fieldsMeta } from '../../themes/rarebit/places/fields/meta.ts';
import { rabbit } from '../../themes/rarebit/rabbit/index.ts';
import { DARK, LIT, testMoving, testWorld } from './helpers.ts';
import { loadOracle } from './oracle.ts';

const GLOWS = [
	() => 1,
	(p: number) => 0.6 + 0.09 * p,
	(p: number) => 1.55 - 0.05 * p,
];
const VIEWS = [
	[640, 422, 0],
	[480, 300, 36],
	[195, 422, 0],
	[576, 360, 8],
] as const;
const CAMS = [0, 16, 332, 776, 1036];

test('lit lamps change the frame exactly as the sketch does, when the camera sits on a multiple of four', () => {
	const { Wire } = loadOracle();
	const world = testWorld();
	let changed = 0;
	for (const glow of GLOWS) {
		bakeLights(world, LIT, glow, 0, 2200);
		for (const [vw, vh, vy] of VIEWS)
			for (const cam of CAMS) {
				const vp = { ...viewportOf(fieldsMeta, vw, vh), vy };
				const moving = testMoving(cam, 4321, 0.4, 2 + Math.floor(cam / 120));
				const offsets = offsetsOf(
					fieldsMeta,
					vp,
					cam,
					4321,
					new Int32Array(16),
				);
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
				const state = {
					cam,
					t: 4321,
					glow,
					rabbit: moving.actor,
					birds: moving.birds,
					sparks: moving.sparks,
				};
				const theirs = Wire.compose(vp, {
					...state,
					lamp: (i: number) => LIT[i] ?? null,
				});
				assert.ok(
					Buffer.from(idx).equals(Buffer.from(theirs)),
					`${vw}x${vh} camera ${cam}`,
				);
				const dark = Wire.compose(vp, { ...state, lamp: () => null });
				for (let i = 0; i < dark.length; i++)
					if (dark[i] !== theirs[i]) changed++;
			}
	}
	assert.ok(changed > 300_000, String(changed));
});
test("rewriting one lamp's columns gives the same layer as rewriting all of them", () => {
	const a = testWorld();
	const b = testWorld();
	const lamps = [...LIT];
	bakeLights(a, lamps, () => 1, 0, 2200);
	lamps[12] = 3;
	assert.deepEqual(lampSpan(fieldsMeta, 12), [1508, 1660]);
	bakeLights(a, lamps, () => 1, 1508, 1660);
	bakeLights(b, lamps, () => 1, 0, 2200);
	assert.ok(Buffer.from(a.lights.px).equals(Buffer.from(b.lights.px)));
	bakeLights(a, lamps, (p) => (p === 7 ? 1.3 : 1), ...lampSpan(fieldsMeta, 7));
	bakeLights(b, lamps, (p) => (p === 7 ? 1.3 : 1), 0, 2200);
	assert.ok(Buffer.from(a.lights.px).equals(Buffer.from(b.lights.px)));
});
test('with every lamp dark the lights layer is empty, and light never covers a pole or a wire', () => {
	const world = testWorld();
	bakeLights(world, LIT, () => 1, 0, 2200);
	const lantern = new Set([
		...world.lantern.level,
		...world.lantern.core,
		...world.lantern.halo,
	]);
	for (let i = 0; i < world.lights.px.length; i++) {
		const v = world.lights.px[i] ?? NONE;
		if (v === NONE || world.layers.line.px[i] === NONE) continue;
		assert.ok(
			lantern.has(v) || world.palette.rampOf[v] === 'wood',
			`pixel ${i}`,
		);
	}
	bakeLights(world, DARK, () => 1, 0, 2200);
	assert.ok(world.lights.px.every((v) => v === NONE));
});
