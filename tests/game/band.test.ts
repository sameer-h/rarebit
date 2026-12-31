import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	bandOf,
	foldAfter,
	heldBand,
	trimAfter,
	visibleBottom,
} from '../../src/game/band.ts';

const base = {
	windowH: 720,
	panelBottom: 400,
	visibleBottom: 720,
	cssPerScene: 2,
	vh: 360,
	poleTop: 176,
};
const phone = {
	windowH: 852,
	panelBottom: 384,
	visibleBottom: 852,
	cssPerScene: 3,
	vh: 284,
	poleTop: 176,
};

test('the perch sits under the panel with room for a hop, and never lower than the band allows', () => {
	assert.deepEqual(bandOf(base), {
		poleAt: 258 / 360,
		above: 82,
		room: 160,
		show: true,
	});
	assert.deepEqual(bandOf(phone), {
		poleAt: 186 / 284,
		above: 10,
		room: 156,
		show: true,
	});
	const home = bandOf({ ...base, panelBottom: 0 });
	assert.ok(Math.abs(home.poleAt - 0.47) < 1e-9);
	assert.deepEqual([home.above, home.room, home.show], [0, 360, true]);
});

test('with a keyboard open the band is too short for a hop, and the perch goes to its foot', () => {
	assert.deepEqual(bandOf({ ...phone, visibleBottom: 516 }), {
		poleAt: 150 / 284,
		above: 0,
		room: 44,
		show: false,
	});
	assert.deepEqual(bandOf({ ...base, panelBottom: 900 }), {
		poleAt: 338 / 360,
		above: 162,
		room: 0,
		show: false,
	});
});

test('numbers that make no sense change nothing', () => {
	assert.deepEqual(
		bandOf({ ...base, visibleBottom: Number.NaN }),
		bandOf(base),
	);
	assert.deepEqual(bandOf({ ...base, visibleBottom: 5000 }), bandOf(base));
	assert.deepEqual(
		bandOf({ ...base, panelBottom: Number.NaN }),
		bandOf({ ...base, panelBottom: 0 }),
	);
	for (const bad of [0, -2, Number.NaN])
		assert.deepEqual(bandOf({ ...base, cssPerScene: bad }), {
			poleAt: 0.47,
			above: 0,
			room: 0,
			show: false,
		});
});

test('the visible part of the window ends at the keyboard, and only at a keyboard', () => {
	assert.equal(visibleBottom(null, 852), 852);
	assert.equal(
		visibleBottom({ height: 852, offsetTop: 0, scale: 1 }, 852),
		852,
	);
	assert.equal(
		visibleBottom({ height: 516, offsetTop: 0, scale: 1 }, 852),
		516,
	);
	assert.equal(
		visibleBottom({ height: 516, offsetTop: 40, scale: 1 }, 852),
		556,
	);
	assert.equal(
		visibleBottom({ height: 426, offsetTop: 0, scale: 2 }, 852),
		852,
	);
	assert.equal(visibleBottom(null, 852, 336), 516);
	assert.equal(visibleBottom(null, 300, 336), 0);
	for (const height of [Number.NaN, 0, -1])
		assert.equal(visibleBottom({ height, offsetTop: 0, scale: 1 }, 852), 852);
	assert.equal(
		visibleBottom({ height: 2000, offsetTop: 0, scale: 1 }, 852),
		852,
	);
});

test('the panel folds for a result the band cannot hold, stays folded for it, and never folds a live prompt', () => {
	assert.equal(foldAfter(null, null, false), null);
	assert.equal(foldAfter(3, null, true), null);
	assert.equal(foldAfter(null, 2, true), null);
	assert.equal(foldAfter(null, 2, false), 2);
	assert.equal(foldAfter(2, 2, true), 2);
	assert.equal(foldAfter(2, 2, false), 2);
	assert.equal(foldAfter(2, 3, true), null);
	assert.equal(foldAfter(2, 3, false), 3);
});

test('on the summary the horizon moves only to a place where a hop fits', () => {
	const play = { poleAt: 0.52, above: 30, room: 100, show: true };
	const fits = { poleAt: 0.78, above: 150, room: 90, show: true };
	const tall = { poleAt: 0.94, above: 300, room: 0, show: false };
	assert.equal(heldBand(play, fits, true), fits);
	assert.equal(heldBand(play, tall, true), play);
	assert.equal(heldBand(fits, tall, true), fits);
	assert.equal(heldBand(play, tall, false), tall);
});

test('a box below 45% of the height on a phone gives up one more step, to at most two', () => {
	assert.equal(trimAfter(0, 460, 1000, false), 1);
	assert.equal(trimAfter(1, 460, 1000, false), 2);
	assert.equal(trimAfter(2, 460, 1000, false), 2);
});

test('a box at or above 45%, or on a wide window, keeps its step', () => {
	for (const step of [0, 1, 2] as const) {
		assert.equal(trimAfter(step, 450, 1000, false), step);
		assert.equal(trimAfter(step, 440, 1000, false), step);
		assert.equal(trimAfter(step, 900, 1000, true), step);
	}
});

test('a number that is not finite, or a height that is not above zero, changes nothing', () => {
	assert.equal(trimAfter(0, Number.NaN, 1000, false), 0);
	assert.equal(trimAfter(1, Number.POSITIVE_INFINITY, 1000, false), 1);
	assert.equal(trimAfter(0, 460, Number.NaN, false), 0);
	assert.equal(trimAfter(0, 460, Number.POSITIVE_INFINITY, false), 0);
	assert.equal(trimAfter(1, 460, 0, false), 1);
	assert.equal(trimAfter(1, 460, -5, false), 1);
});
