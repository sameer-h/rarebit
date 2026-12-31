import assert from 'node:assert/strict';
import test from 'node:test';
import type { Effect, RoundState } from '../../src/core/round.ts';
import {
	bitsOf,
	bitsShown,
	litAfter,
	openingOf,
	sceneCallOf,
} from '../../src/game/link.ts';

test('the bits of a round so far, with 0 for a miss', () => {
	const state = {
		results: [
			{
				kind: 'answer',
				id: 'a',
				label: 'A',
				bits: 3,
				typed: 'a',
				corrected: false,
			},
			{ kind: 'miss', typed: '' },
			{
				kind: 'answer',
				id: 'b',
				label: 'B',
				bits: 6,
				typed: 'b',
				corrected: false,
			},
		],
	} as unknown as RoundState;
	assert.deepEqual(bitsOf(state), [3, 0, 6]);
	assert.deepEqual(bitsOf({ results: [] } as unknown as RoundState), []);
	assert.deepEqual(
		[
			bitsShown(state, null),
			bitsShown(state, 2),
			bitsShown(state, 0),
			bitsShown(state, 6),
		],
		[9, 5, 3, 9],
	);
	assert.equal(bitsShown({ results: [] } as unknown as RoundState, null), 0);
});

test('a locked answer starts a run of its bits, a miss starts none, and a shown prompt hands the lights back', () => {
	const result = {
		kind: 'answer',
		id: 'a',
		label: 'A',
		bits: 5,
		typed: 'a',
		corrected: false,
	} as const;
	assert.deepEqual(sceneCallOf({ type: 'locked', prompt: 0, result }), {
		call: 'answer',
		bits: 5,
	});
	assert.equal(
		sceneCallOf({
			type: 'locked',
			prompt: 0,
			result: { kind: 'miss', typed: '' },
		}),
		null,
	);
	assert.deepEqual(sceneCallOf({ type: 'shown', prompt: 1 }), {
		call: 'shown',
	});
	for (const effect of [
		{ type: 'hint' },
		{ type: 'save' },
		{ type: 'rejected', input: 'x' },
		{ type: 'stage', from: 0, to: 1 },
		{ type: 'finished', total: 12, rank: 8 },
	] as Effect[])
		assert.equal(sceneCallOf(effect), null, effect.type);
});

test('a round this press started gets nightfall, a round found in progress is restored, and no round does nothing', () => {
	const state = { results: [] } as unknown as RoundState;
	assert.equal(openingOf(true, state), 'begin');
	assert.equal(openingOf(false, state), 'restore');
	assert.equal(openingOf(false, null), null);
	assert.equal(openingOf(true, null), null);
});

test('the lights start at none when an answer locks, follow the lamps, and are whole when nothing is running', () => {
	assert.equal(litAfter(null, { type: 'locked', fast: false }), 0);
	assert.equal(litAfter(null, { type: 'locked', fast: true }), null);
	assert.equal(litAfter(0, { type: 'land', lit: 2 }), 2);
	assert.equal(litAfter(null, { type: 'land', lit: 2 }), null);
	assert.equal(litAfter(2, { type: 'finish' }), null);
	assert.equal(litAfter(3, { type: 'shown' }), null);
	for (const lit of [null, 0, 3])
		assert.equal(litAfter(lit, { type: 'opened' }), null);
});
