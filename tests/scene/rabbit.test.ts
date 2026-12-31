import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Put } from '../../src/scene/actor.ts';
import { rabbit } from '../../themes/rarebit/rabbit/index.ts';
import type { RabbitPose } from '../../themes/rarebit/rabbit/shape.ts';
import { scene } from '../../themes/rarebit/scene.ts';
import { loadOracle } from './oracle.ts';

const SLOTS = ['k5', 'k4', 'k3', 'k0', 'r2', 'r3'];
type Draws = (put: Put) => void;
const pixels = (draw: Draws) => {
	const out: [number, number, string][] = [];
	draw((x, y, slot) => out.push([x, y, slot]));
	return out;
};

test("every pose and every drawn pixel is the sketch's", () => {
	const { Rabbit } = loadOracle();
	const same = (
		mine: RabbitPose,
		theirs: Record<string, number>,
		what: string,
	) => {
		assert.deepEqual(mine, theirs, what);
		assert.deepEqual(
			pixels((put) => rabbit.draw(put, 100, 50, mine)),
			pixels((put) => Rabbit.draw(put, 100, 50, theirs)),
			what,
		);
	};
	same(rabbit.seated(), Rabbit.seated(), 'seated');
	for (let k = 0; k <= 200; k++) {
		const u = k / 200;
		const mine = rabbit.hop(u);
		const theirs = Rabbit.hop(u);
		assert.deepEqual(
			[mine.travel, mine.lift],
			[theirs.travel, theirs.lift],
			`hop ${u}`,
		);
		same(mine.pose, theirs.pose, `hop ${u}`);
		same(rabbit.settle(u), Rabbit.settle(u), `settle ${u}`);
	}
	for (let ms = 0; ms <= 12_000; ms += 37)
		same(rabbit.idle(ms), Rabbit.idle(ms), `idle ${ms}`);
	for (const u of [-1, 2, Number.NaN])
		assert.deepEqual(rabbit.hop(u), Rabbit.hop(u));
});
test('the hop only travels forward, leaves the perch and returns to it, and joins up with the next hop', () => {
	let last = 0;
	let peak = 0;
	let peakAt = 0;
	for (let k = 0; k <= 1000; k++) {
		const { travel, lift } = rabbit.hop(k / 1000);
		assert.ok(travel >= last && lift >= 0, `at ${k}`);
		if (lift > peak) [peak, peakAt] = [lift, k / 1000];
		last = travel;
	}
	assert.deepEqual(
		[
			rabbit.hop(0).travel,
			rabbit.hop(0).lift,
			rabbit.hop(1).travel,
			rabbit.hop(1).lift,
		],
		[0, 0, 1, 0],
	);
	assert.ok(
		peak > 0.99 && peakAt > 0.4 && peakAt < 0.6,
		`${peak} at ${peakAt}`,
	);
	assert.deepEqual(rabbit.hop(1).pose, rabbit.hop(0).pose);
});
test('seated, its feet rest on the perch, and no pose swells or shrinks by more than a quarter', () => {
	const seated = pixels((put) => rabbit.draw(put, 100, 50, rabbit.seated()));
	assert.equal(seated.length, 451);
	for (const pose of [
		rabbit.seated(),
		rabbit.hop(0).pose,
		rabbit.hop(1).pose,
		rabbit.settle(1),
		rabbit.idle(0),
		rabbit.idle(1500),
	]) {
		const drawn = pixels((put) => rabbit.draw(put, 100, 50, pose));
		assert.equal(Math.max(...drawn.map(([, y]) => y)), 50);
		assert.equal(drawn.filter(([, y]) => y === 50).length, 16);
	}
	for (let k = 0; k <= 100; k++) {
		const drawn = pixels((put) =>
			rabbit.draw(put, 100, 50, rabbit.hop(k / 100).pose),
		);
		assert.ok(
			drawn.length >= 451 * 0.75 && drawn.length <= 451 * 1.25,
			`${k}: ${drawn.length}`,
		);
		for (const [, , slot] of drawn) assert.ok(SLOTS.includes(slot), slot);
	}
});
test('the theme hands the rabbit to the engine', () => {
	assert.equal(scene.actor, rabbit);
});
