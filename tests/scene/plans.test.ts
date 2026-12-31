import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FLAT, FULL, lookOf } from '../../src/scene/depth.ts';
import { NONE } from '../../src/scene/layer.ts';
import { LAYERS } from '../../src/scene/place.ts';
import { fieldsMeta } from '../../themes/rarebit/places/fields/meta.ts';
import { buildPlans } from '../../tools/scene/plans.ts';
import { testPainted, testPalette } from './helpers.ts';
import { loadOracle } from './oracle.ts';

const levelOf = (mix: number) => {
	let n = 0;
	for (let b = 0; b < 16; b++) if (mix > (b + 0.5) / 16) n++;
	return n;
};
const plans = () =>
	buildPlans(testPalette(), testPainted().layers, fieldsMeta.night);
const scenery = (i: number) => {
	const name = testPalette().rampOf[i];
	return name != null && name in fieldsMeta.night;
};

test("the two, four and sixteen colour plans are the sketch's", () => {
	const { Wire } = loadOracle();
	const { tables, sixteen } = plans();
	assert.equal(tables.length, 5 * 768);
	assert.deepEqual(
		sixteen,
		[63, 177, 55, 70, 60, 62, 136, 67, 201, 51, 154, 58, 94, 150, 159, 165],
	);
	for (let t = 0; t < 3; t++) {
		const theirs = Wire.PLANS[t];
		assert.ok(theirs);
		for (let i = 0; i < 242; i++) {
			const level = tables[t * 768 + 512 + i];
			assert.equal(level, levelOf(theirs.mix[i] ?? 0), `table ${t} level ${i}`);
			if (level !== 16)
				assert.equal(tables[t * 768 + i], theirs.lo[i], `table ${t} lo ${i}`);
			if (level !== 0)
				assert.equal(
					tables[t * 768 + 256 + i],
					theirs.hi[i],
					`table ${t} hi ${i}`,
				);
		}
	}
});
test("the hard round's night is the same plan in amber", () => {
	const { tables } = plans();
	for (const [standard, hard] of [
		[0, 3],
		[1, 4],
	] as const)
		for (let i = 0; i < 248; i++)
			for (const row of [0, 256, 512]) {
				const teal = tables[standard * 768 + row + i] ?? 0;
				const want = row !== 512 && scenery(i) ? teal + 6 : teal;
				assert.equal(
					tables[hard * 768 + row + i],
					want,
					`table ${hard} row ${row} entry ${i}`,
				);
			}
});
test('each plan leaves exactly its number of scenery colours and never changes a light', () => {
	const { tables } = plans();
	const used = new Set<number>();
	for (const name of LAYERS)
		for (const v of testPainted().layers[name].px) if (v !== NONE) used.add(v);
	for (const [t, count] of [
		[0, 2],
		[1, 4],
		[2, 16],
		[3, 2],
		[4, 4],
	] as const) {
		const out = new Set<number>();
		for (let i = 0; i < 248; i++) {
			const lo = tables[t * 768 + i];
			const hi = tables[t * 768 + 256 + i];
			const level = tables[t * 768 + 512 + i];
			if (!scenery(i)) {
				assert.deepEqual([lo, level], [i, 0], `table ${t} light ${i}`);
				continue;
			}
			if (!used.has(i)) continue;
			if (level !== 16) out.add(lo ?? -1);
			if (level !== 0) out.add(hi ?? -1);
		}
		assert.equal(out.size, count, `table ${t}`);
	}
});
test('a round and a stage name a table, and full colour names none', () => {
	assert.deepEqual(
		([0, 1, 2, 3] as const).map((s) => lookOf('standard', s)),
		[0, 1, 2, FULL],
	);
	assert.deepEqual(
		([0, 1, 2, 3] as const).map((s) => lookOf('hard', s)),
		[3, 4, 2, FULL],
	);
	assert.deepEqual([FULL, FLAT], [5, 6]);
});
