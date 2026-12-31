import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	cueAfterChange,
	firstPress,
	levelStep,
	type SoundCue,
	soundFor,
	stepLevel,
} from '../../src/game/sound.ts';

test('nothing sounds unless sound was chosen, and each part obeys its own level', () => {
	const on = { sound: 'on', music: 1, effects: 1 } as const;
	const locked = (bits: number): SoundCue => ({
		type: 'effect',
		round: 'hard',
		effect: {
			type: 'locked',
			prompt: 0,
			result: {
				kind: 'answer',
				id: 'a',
				label: 'A',
				bits,
				typed: 'a',
				corrected: false,
			},
		},
	});
	const miss: SoundCue = {
		type: 'effect',
		round: 'hard',
		effect: { type: 'locked', prompt: 0, result: { kind: 'miss', typed: '' } },
	};
	for (const sound of ['unset', 'muted'] as const)
		for (const cue of [
			{ type: 'started', round: 'standard' } as const,
			locked(3),
		])
			assert.equal(soundFor(cue, { ...on, sound }), null);
	assert.deepEqual(soundFor({ type: 'started', round: 'standard' }, on), {
		act: 'music',
		bpm: 108,
	});
	assert.deepEqual(soundFor({ type: 'resumed', round: 'hard' }, on), {
		act: 'music',
		bpm: 120,
	});
	assert.deepEqual(
		soundFor({ type: 'started', round: 'hard' }, { ...on, music: 0 }),
		{ act: 'tempo', bpm: 120 },
	);
	assert.deepEqual(
		soundFor({ type: 'resumed', round: 'standard' }, { ...on, music: 0 }),
		{ act: 'tempo', bpm: 108 },
	);
	assert.deepEqual(soundFor(locked(5), on), {
		act: 'reward',
		notes: 5,
		every: 3,
	});
	assert.deepEqual(soundFor(locked(6), on), {
		act: 'reward',
		notes: 6,
		every: 2,
	});
	assert.equal(soundFor(locked(5), { ...on, effects: 0 }), null);
	assert.equal(soundFor(miss, on), null);
	assert.equal(
		soundFor({ type: 'effect', round: 'hard', effect: { type: 'hint' } }, on),
		null,
	);
	assert.deepEqual(soundFor({ type: 'left' }, { ...on, sound: 'muted' }), {
		act: 'quiet',
	});
});

test('a press on a page that finds a round in play keeps trying until sound has started', () => {
	assert.deepEqual(firstPress('muted', false), {
		unlock: false,
		resume: false,
		disarm: true,
	});
	assert.deepEqual(firstPress('unset', true), {
		unlock: false,
		resume: false,
		disarm: true,
	});
	assert.deepEqual(firstPress('on', false), {
		unlock: true,
		resume: true,
		disarm: false,
	});
	assert.deepEqual(firstPress('on', true), {
		unlock: false,
		resume: true,
		disarm: true,
	});
});

test('a level moves in quarters and stops at the ends', () => {
	assert.deepEqual(
		[
			stepLevel(1, -1),
			stepLevel(0.75, -1),
			stepLevel(0, -1),
			stepLevel(0, 1),
			stepLevel(1, 1),
		],
		[0.75, 0.5, 0, 0.25, 1],
	);
	assert.deepEqual(
		[stepLevel(0.6, 1), stepLevel(0.6, -1), stepLevel(Number.NaN, 1)],
		[0.75, 0.25, 1],
	);
});

test('a level is shown as one of five steps', () => {
	assert.deepEqual(
		[0, 0.25, 0.5, 0.75, 1, 0.6, 0.1, -1, 2, Number.NaN].map(levelStep),
		[0, 1, 2, 3, 4, 2, 0, 0, 4, 4],
	);
});

test('a change of sound during a round starts or stops the music at once, and elsewhere nothing plays', () => {
	assert.deepEqual(cueAfterChange('hard', 'on'), {
		type: 'resumed',
		round: 'hard',
	});
	assert.deepEqual(cueAfterChange('standard', 'muted'), { type: 'left' });
	assert.deepEqual(cueAfterChange('standard', 'unset'), { type: 'left' });
	for (const sound of ['on', 'muted', 'unset'] as const)
		assert.equal(cueAfterChange(null, sound), null);
});
