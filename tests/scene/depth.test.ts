import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cyclePalette } from '../../src/scene/cycle.ts';
import {
	type Circle,
	EDGE4,
	FLAT,
	FULL,
	inCircle,
	lookOf,
} from '../../src/scene/depth.ts';
import { bakeLights, type Lamps } from '../../src/scene/lights.ts';
import { cell } from '../../src/scene/math.ts';
import { drawOverlay } from '../../src/scene/overlay.ts';
import { refIndices, refRgba } from '../../src/scene/reference.ts';
import { offsetsOf, viewportOf } from '../../src/scene/view.ts';
import { fieldsMeta } from '../../themes/rarebit/places/fields/meta.ts';
import { rabbit } from '../../themes/rarebit/rabbit/index.ts';
import { DARK, LIT, testMoving, testPalette, testWorld } from './helpers.ts';
import { loadOracle } from './oracle.ts';

const SIZE = 640 * 422;
function lined(lamps: Lamps) {
	const { Wire } = loadOracle();
	const world = testWorld();
	bakeLights(world, lamps, () => 1, 0, 2200);
	const vp = viewportOf(fieldsMeta, 640, 422);
	const moving = testMoving(0, 0, 0, 1);
	const offsets = offsetsOf(fieldsMeta, vp, 0, 0, new Int32Array(16));
	const overlay = drawOverlay(
		world,
		rabbit,
		vp,
		offsets,
		moving,
		new Uint8Array(SIZE),
	);
	const idx = new Uint8Array(SIZE);
	const cells = new Uint8Array(SIZE);
	refIndices(world, vp, offsets, overlay, idx, cells);
	const theirs = Wire.compose(vp, {
		cam: 0,
		t: 0,
		lamp: (i: number) => lamps[i] ?? null,
		glow: () => 1,
		rabbit: moving.actor,
		birds: moving.birds,
		sparks: moving.sparks,
	});
	const palette = cyclePalette(world.palette, 0, new Uint8Array(1024));
	const mine = (outside: number, circle: Circle | null = null, fade = 256) =>
		refRgba(
			world,
			vp,
			idx,
			cells,
			palette,
			outside,
			circle,
			fade,
			new Uint8Array(SIZE * 4),
		);
	return { Wire, world, vp, idx, theirs, mine };
}
const differing = (a: Uint8Array, b: Uint8Array) => {
	let n = 0;
	for (let i = 0; i < a.length; i += 4)
		if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2]) n++;
	return n;
};

test("the palette moves with time as the sketch's does", () => {
	const { Wire } = loadOracle();
	const pal = testPalette();
	for (const t of [0, 1, 130, 999, 12_345.6, 86_400_000]) {
		const out = cyclePalette(pal, t, new Uint8Array(1024));
		const theirs = Wire.cycle(t);
		for (let i = 0; i < 242; i++)
			assert.deepEqual(
				[...out.subarray(i * 4, i * 4 + 4)],
				[...(theirs[i] ?? []), 255],
				`${t} entry ${i}`,
			);
		for (let i = 242; i < 248; i++)
			assert.deepEqual([...out.subarray(i * 4, i * 4 + 3)], pal.rgb[i]);
		assert.deepEqual([...out.subarray(248 * 4, 249 * 4)], [0, 0, 0, 255]);
	}
});
test("two, four, sixteen and full colour are the sketch's pictures at the lined-up view", () => {
	for (const lamps of [DARK, LIT]) {
		const { Wire, vp, theirs, mine } = lined(lamps);
		for (const stage of [0, 1, 2, 3] as const) {
			const want = Wire.toRGBA(
				vp,
				theirs,
				Wire.cycle(0),
				stage,
				null,
				new Uint8Array(SIZE * 4),
			);
			assert.ok(
				Buffer.from(mine(lookOf('standard', stage))).equals(Buffer.from(want)),
				`stage ${stage}`,
			);
		}
	}
});
test("the hard round's night shows only its amber tones and the lights", () => {
	const { world, idx, mine } = lined(LIT);
	const tones = (list: number[]) =>
		new Set(list.map((i) => (world.palette.rgb[i] ?? []).join()));
	for (const [stage, allowed] of [
		[0, tones([246, 247])],
		[1, tones([242, 243, 244, 245])],
	] as const) {
		const rgba = mine(lookOf('hard', stage));
		for (let o = 0; o < SIZE; o++) {
			const name = world.palette.rampOf[idx[o] ?? 0];
			if (name != null && name in fieldsMeta.night)
				assert.ok(
					allowed.has(`${rgba[o * 4]},${rgba[o * 4 + 1]},${rgba[o * 4 + 2]}`),
					`stage ${stage} pixel ${o}`,
				);
		}
	}
});
test('at two colours a lit lantern leaves the ground as it was, and at four it lifts it', () => {
	const lit = lined(LIT);
	const dark = lined(DARK);
	const changed = (look: number) => {
		const a = lit.mine(look);
		const b = dark.mine(look);
		let scenery = 0;
		let lights = 0;
		for (let o = 0; o < SIZE; o++) {
			if (
				a[o * 4] === b[o * 4] &&
				a[o * 4 + 1] === b[o * 4 + 1] &&
				a[o * 4 + 2] === b[o * 4 + 2]
			)
				continue;
			const name = lit.world.palette.rampOf[lit.idx[o] ?? 0];
			if (name != null && name in fieldsMeta.night) scenery++;
			else lights++;
		}
		return [scenery, lights];
	};
	for (const round of ['standard', 'hard'] as const) {
		const [groundAtTwo, lightsAtTwo] = changed(lookOf(round, 0));
		assert.equal(groundAtTwo, 0, round);
		assert.ok((lightsAtTwo ?? 0) > 100, round);
		assert.ok((changed(lookOf(round, 1))[0] ?? 0) > 1000, round);
	}
});
test("the circle's edge is the sketch's to within a tenth of a percent, and exact when it covers all or nothing", () => {
	assert.deepEqual(
		EDGE4,
		[-41, -36, -30, -25, -19, -14, -8, -3, 3, 8, 14, 19, 25, 30, 36, 41],
	);
	const { Wire, vp, theirs, mine } = lined(DARK);
	for (const r of [10.3, 77.77, 240.5]) {
		const want = Wire.toRGBA(
			vp,
			theirs,
			Wire.cycle(0),
			0,
			{ x: 200, y: 150, r, to: 3 },
			new Uint8Array(SIZE * 4),
		);
		const got = mine(0, {
			x: 200,
			y: 150,
			r4: Math.round(r * 4),
			inside: FULL,
		});
		assert.ok(
			differing(got, want) <= 270,
			`radius ${r}: ${differing(got, want)}`,
		);
		assert.ok(differing(got, mine(0)) > 0);
	}
	for (const r4 of [0, -40])
		assert.ok(
			Buffer.from(mine(0, { x: 200, y: 150, r4, inside: FULL })).equals(
				Buffer.from(mine(0)),
			),
		);
	assert.ok(
		Buffer.from(mine(0, { x: 200, y: 150, r4: 9000, inside: FULL })).equals(
			Buffer.from(mine(FULL)),
		),
	);
	assert.equal(
		inCircle({ x: 200, y: 150, r4: 400, inside: FULL }, 200, 150),
		true,
	);
	assert.equal(
		inCircle({ x: 200, y: 150, r4: 400, inside: FULL }, 400, 150),
		false,
	);
	assert.equal(cell(200, 148), 0);
	assert.equal(
		inCircle({ x: 200, y: 148, r4: 1, inside: FULL }, 200, 148),
		true,
	);
	assert.equal(
		inCircle({ x: 200, y: 148, r4: 0, inside: FULL }, 200, 148),
		false,
	);
});
test("the flat look and the fade both lead to the game's background colour", () => {
	const { world, mine } = lined(DARK);
	const flat = world.palette.rgb[world.flat] ?? [];
	const hidden = mine(FLAT);
	const faded = mine(FULL, null, 0);
	for (const rgba of [hidden, faded])
		for (let o = 0; o < SIZE * 4; o += 4)
			assert.deepEqual(
				[rgba[o], rgba[o + 1], rgba[o + 2], rgba[o + 3]],
				[...flat, 255],
			);
	const full = mine(FULL);
	const half = mine(FULL, null, 128);
	for (let o = 0; o < SIZE * 4; o += 4001)
		if (o % 4 !== 3)
			assert.equal(
				half[o],
				((full[o] ?? 0) * 128 + (flat[o % 4] ?? 0) * 128) >> 8,
			);
	const iris = mine(FLAT, { x: 320, y: 211, r4: 200, inside: FULL });
	assert.deepEqual([iris[0], iris[1], iris[2]], flat);
	assert.deepEqual(
		[...iris.subarray((211 * 640 + 320) * 4, (211 * 640 + 320) * 4 + 3)],
		[...full.subarray((211 * 640 + 320) * 4, (211 * 640 + 320) * 4 + 3)],
	);
});
