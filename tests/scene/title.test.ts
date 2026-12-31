import assert from 'node:assert/strict';
import { test } from 'node:test';
import { drawTitle } from '../../src/scene/title.ts';
import { viewportOf } from '../../src/scene/view.ts';
import { scene, strings } from '../../src/theme.ts';
import { fieldsMeta } from '../../themes/rarebit/places/fields/meta.ts';
import { testWorld } from './helpers.ts';

const at = (reduced: boolean, homeT: number, t: number, leaving: number) => {
	const world = testWorld();
	const seen = new Map<string, number>();
	drawTitle(
		scene.title,
		world,
		viewportOf(fieldsMeta, 640, 422),
		homeT,
		t,
		leaving,
		reduced,
		(x, y, idx) => seen.set(`${x},${y}`, idx),
	);
	return { world, seen };
};

test('one lantern per letter of the name and one for the cursor, each in its level colour once lit', () => {
	assert.equal(scene.title.word, strings.name.toUpperCase());
	assert.deepEqual(
		Object.keys(scene.title.glyphs).sort(),
		[...new Set(scene.title.word)].sort(),
	);
	const { world, seen } = at(true, 0, 0, 0);
	for (let i = 0; i < 8; i++) {
		const bx = 264 + 19 * i;
		const by = 63 + (i % 2 ? 5 : 0);
		assert.equal(
			seen.get(`${bx + 2},${by}`),
			world.lantern.level[i],
			`lantern ${i}`,
		);
		assert.equal(seen.get(`${bx + 6},${by + 3}`), 0, `ink ${i}`);
	}
	assert.equal(seen.get(`${264 + 19 * 7 + 8},${63 + 5 + 9}`), 0);
	assert.equal(seen.has(`${264 + 19 * 8 + 2},63`), false);
});
test('lanterns light one after another, bob gently, and rise away when a round starts', () => {
	const dark = at(false, 0, 0, 0).seen;
	assert.equal(dark.get('266,63'), 2);
	const litAt = (homeT: number) => {
		const { world, seen } = at(false, homeT, 0, 0);
		const drawn = new Set(seen.values());
		return world.lantern.halo
			.map((halo, i) => (drawn.has(halo) ? i : -1))
			.filter((i) => i >= 0);
	};
	assert.deepEqual(litAt(0), []);
	assert.deepEqual(litAt(901), [0]);
	assert.deepEqual(litAt(900 + 3 * 170 + 10), [0, 1, 2, 3]);
	assert.deepEqual(litAt(5000), [0, 1, 2, 3, 4, 5, 6, 7]);
	const a = JSON.stringify([...at(false, 5000, 0, 0).seen]);
	const b = JSON.stringify([...at(false, 5000, 1100, 0).seen]);
	assert.notEqual(a, b);
	const gone = at(false, 5000, 0, 1).seen;
	for (const key of gone.keys()) assert.ok(Number(key.split(',')[1]) < 0, key);
});
test('with reduced motion the lanterns are lit and still, and are simply gone when a round starts', () => {
	assert.equal(
		JSON.stringify([...at(true, 0, 0, 0).seen]),
		JSON.stringify([...at(true, 5000, 7777, 0).seen]),
	);
	assert.equal(at(true, 5000, 0, 0.01).seen.size, 0);
});
