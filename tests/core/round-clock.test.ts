import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Stamp } from '../../src/core/clock.ts';
import {
	clockOf,
	isRoundState,
	type RoundState,
	reduce,
	restore,
} from '../../src/core/round.ts';
import {
	accept,
	ambiguous,
	answer,
	at,
	begin,
	confirm,
	invalid,
	perl,
	play,
	python,
	reject,
} from './round-helpers.ts';

test('the clock starts when the read beat ends', () => {
	const { state } = play([begin()]);
	assert.deepEqual(clockOf(state, at(2999)), {
		phase: 'read',
		remainingMs: 45_000,
		limitMs: 45_000,
		usedMs: 0,
	});
	assert.deepEqual(clockOf(state, at(3000)), {
		phase: 'run',
		remainingMs: 45_000,
		limitMs: 45_000,
		usedMs: 0,
	});
	assert.equal(clockOf(state, at(10_000)).remainingMs, 38_000);
	assert.equal(
		clockOf(play([begin({ round: 'hard' })]).state, at(10_000)).remainingMs,
		23_000,
	);
	assert.deepEqual(clockOf(state, at(48_000)), {
		phase: 'over',
		remainingMs: 0,
		limitMs: 45_000,
		usedMs: 45_000,
	});
});
test('typing during the read beat starts the clock early', () => {
	const { state } = play([begin(), { type: 'typed', ms: 1000, draft: 'p' }]);
	assert.equal(clockOf(state, at(1000)).phase, 'run');
	assert.equal(clockOf(state, at(3000)).remainingMs, 43_000);
});
test('at zero an empty box is a miss', () => {
	const { state, types } = play([
		begin(),
		{ type: 'tick', ms: 47_999 },
		{ type: 'tick', ms: 48_000 },
	]);
	assert.deepEqual(state.results, [{ kind: 'miss', typed: '' }]);
	assert.deepEqual(types.slice(-2), ['locked', 'save']);
});
test('at zero the text in the box is judged once, and an exact match counts', () => {
	const zero = play([
		begin(),
		{ type: 'typed', ms: 40_000, draft: 'python' },
		{ type: 'tick', ms: 48_000 },
		{ type: 'tick', ms: 48_500 },
	]);
	assert.deepEqual(
		zero.effects.filter((e) => e.type === 'judge'),
		[{ type: 'judge', seq: 1, prompt: 0, input: 'python', final: true }],
	);
	const { state } = play(
		[{ type: 'verdict', ms: 48_600, seq: 1, verdict: accept(python) }],
		zero.state,
	);
	assert.deepEqual(state.results, [
		{
			kind: 'answer',
			id: 'python',
			label: 'Python',
			bits: 1,
			typed: 'python',
			corrected: false,
		},
	]);
});
test('at zero a single near miss counts and is marked as corrected', () => {
	const { state } = play([
		begin(),
		{ type: 'typed', ms: 40_000, draft: 'pyhton' },
		{ type: 'tick', ms: 48_000 },
		{ type: 'verdict', ms: 48_010, seq: 1, verdict: confirm(python) },
	]);
	assert.deepEqual(state.results, [
		{
			kind: 'answer',
			id: 'python',
			label: 'Python',
			bits: 1,
			typed: 'pyhton',
			corrected: true,
		},
	]);
});
test('at zero an ambiguous, known wrong or unknown text is a miss', () => {
	for (const verdict of [ambiguous(python, perl), invalid(), reject]) {
		const { state, types } = play([
			begin(),
			{ type: 'typed', ms: 40_000, draft: 'p' },
			{ type: 'tick', ms: 48_000 },
			{ type: 'verdict', ms: 48_010, seq: 1, verdict },
		]);
		assert.deepEqual(state.results, [{ kind: 'miss', typed: 'p' }]);
		assert.ok(
			!types.includes('ask') &&
				!types.includes('choose') &&
				!types.includes('explain') &&
				!types.includes('rejected'),
		);
	}
});
test('a question on screen at zero locks as corrected, and a choice on screen is a miss', () => {
	const asked = play([
		begin(),
		...answer('pyhton', confirm(python), 40_000, 1),
		{ type: 'tick', ms: 48_000 },
	]);
	assert.deepEqual(asked.state.results, [
		{
			kind: 'answer',
			id: 'python',
			label: 'Python',
			bits: 1,
			typed: 'pyhton',
			corrected: true,
		},
	]);
	const offered = play([
		begin(),
		...answer('p', ambiguous(python, perl), 40_000, 1),
		{ type: 'tick', ms: 48_000 },
	]);
	assert.deepEqual(offered.state.results, [{ kind: 'miss', typed: 'p' }]);
});
test('after zero, typing and Enter change nothing, even before any tick', () => {
	const { state, effects } = play([
		begin(),
		{ type: 'typed', ms: 40_000, draft: 'pyt' },
		{ type: 'typed', ms: 48_001, draft: 'python' },
		{ type: 'submit', ms: 48_002 },
	]);
	assert.deepEqual(
		effects.filter((e) => e.type === 'judge'),
		[{ type: 'judge', seq: 1, prompt: 0, input: 'pyt', final: true }],
	);
	assert.equal(state.live?.draft, 'pyt');
});
test('a verdict that arrives after zero, for an Enter pressed in time, is the final one', () => {
	const { state, effects } = play([
		begin(),
		{ type: 'typed', ms: 47_000, draft: 'pyhton' },
		{ type: 'submit', ms: 47_900 },
		{ type: 'tick', ms: 48_100 },
		{ type: 'verdict', ms: 48_200, seq: 1, verdict: confirm(python) },
	]);
	assert.equal(effects.filter((e) => e.type === 'judge').length, 1);
	assert.deepEqual(state.results, [
		{
			kind: 'answer',
			id: 'python',
			label: 'Python',
			bits: 1,
			typed: 'pyhton',
			corrected: true,
		},
	]);
});
test('a known wrong answer explains itself and gives 3 s back, once a prompt', () => {
	const first = play([begin(), ...answer('html', invalid(), 19_980, 1)]);
	assert.deepEqual(first.effects.slice(-2), [
		{
			type: 'explain',
			input: 'html',
			reason: 'HTML is a markup language.',
			gaveBackMs: 3000,
		},
		{ type: 'save' },
	]);
	assert.equal(clockOf(first.state, at(20_000)).remainingMs, 31_000);
	assert.deepEqual(first.state.rejected, ['html']);
	const second = play(answer('css', invalid(), 25_000, 2), first.state);
	assert.equal(second.effects.find((e) => e.type === 'explain')?.gaveBackMs, 0);
	assert.equal(clockOf(second.state, at(26_000)).remainingMs, 25_000);
});
test('the give-back never lifts the clock above its limit', () => {
	const { state, effects } = play([
		begin(),
		...answer('html', invalid(), 3980, 1),
	]);
	assert.equal(effects.find((e) => e.type === 'explain')?.gaveBackMs, 1000);
	assert.equal(clockOf(state, at(4000)).remainingMs, 45_000);
});
test('a known wrong answer kept for the reveal is an ordinary rejection during play', () => {
	const { state, types } = play([
		begin(),
		...answer('html', invalid(false), 19_980, 1),
	]);
	assert.deepEqual(types.slice(-2), ['rejected', 'save']);
	assert.equal(clockOf(state, at(20_000)).remainingMs, 28_000);
});
test('the hint comes once, 25 s into a standard prompt, and never in the hard round', () => {
	const { types } = play([
		begin(),
		{ type: 'tick', ms: 27_999 },
		{ type: 'tick', ms: 28_000 },
		{ type: 'tick', ms: 28_100 },
	]);
	assert.equal(types.filter((t) => t === 'hint').length, 1);
	assert.deepEqual(types.slice(-2), ['hint', 'save']);
	const hard = play([
		begin({ round: 'hard' }),
		{ type: 'tick', ms: 28_000 },
		{ type: 'tick', ms: 29_000 },
	]);
	assert.ok(!hard.types.includes('hint'));
});
test('ticks ask for a save once a second', () => {
	const { types } = play([
		begin(),
		{ type: 'tick', ms: 500 },
		{ type: 'tick', ms: 1000 },
		{ type: 'tick', ms: 1500 },
		{ type: 'tick', ms: 2000 },
	]);
	assert.deepEqual(types, ['shown', 'save', 'save', 'save']);
});
test('a reload keeps the time used, and setting the clock back does not give it back', () => {
	const saved = play([begin(), { type: 'tick', ms: 12_000 }]).state;
	const back: Stamp = { wall: 1_000_000 - 3_600_000, mono: 50, session: 's2' };
	const later: Stamp = {
		wall: back.wall + 10_000,
		mono: 10_050,
		session: 's2',
	};
	const state = restore(JSON.parse(JSON.stringify(saved)) as RoundState, back);
	assert.equal(clockOf(state, back).remainingMs, 36_000);
	assert.equal(clockOf(state, later).remainingMs, 26_000);
	const ticked = reduce(JSON.parse(JSON.stringify(saved)) as RoundState, {
		type: 'tick',
		at: back,
	}).state as RoundState;
	assert.equal(clockOf(ticked, later).remainingMs, 26_000);
});
test('a reload after the deadline judges the saved text once, and a question that was on screen is gone', () => {
	const saved = play([
		begin(),
		...answer('pyhton', confirm(python), 10_000, 1),
		{ type: 'tick', ms: 11_000 },
	]).state;
	const late: Stamp = { wall: 1_060_000, mono: 7, session: 's2' };
	const state = restore(JSON.parse(JSON.stringify(saved)) as RoundState, late);
	assert.equal(state.live?.pending, null);
	assert.deepEqual(reduce(state, { type: 'tick', at: late }).effects, [
		{ type: 'judge', seq: 2, prompt: 0, input: 'pyhton', final: true },
	]);
});
test('time passes while the page is hidden, and a clock that jumps forward counts', () => {
	const hidden = play([begin(), { type: 'hide', ms: 5000 }]);
	assert.deepEqual(hidden.types, ['shown', 'save', 'save']);
	const jumped = reduce(hidden.state, {
		type: 'tick',
		at: { wall: 1_070_000, mono: 10_100, session: 's1' },
	});
	assert.deepEqual((jumped.state as RoundState).results, [
		{ kind: 'miss', typed: '' },
	]);
});
test('close turns the open prompt and every later one into a miss and ends the round', () => {
	const open = play([
		begin({ n: 3 }),
		...answer('perl', accept(perl), 5000, 1),
		{ type: 'next', ms: 6000 },
		{ type: 'typed', ms: 9000, draft: 'pyt' },
	]);
	const { state, effects } = play(
		[{ type: 'close', ms: 90_000_000, session: 's9' }],
		open.state,
	);
	assert.equal(state.phase, 'done');
	assert.equal(state.closed, true);
	assert.deepEqual(state.results.slice(1), [
		{ kind: 'miss', typed: 'pyt' },
		{ kind: 'miss', typed: '' },
	]);
	assert.deepEqual(effects, [
		{ type: 'finished', total: 5, rank: 4 },
		{ type: 'save' },
	]);
});
test('a relaxed round has no deadline and no give-back, and a standard one still hints', () => {
	const { state, effects } = play([
		begin({ relaxed: true }),
		{ type: 'tick', ms: 28_000 },
		...answer('html', invalid(), 600_000, 1),
		{ type: 'tick', ms: 900_000 },
	]);
	assert.equal(state.phase, 'live');
	assert.equal(effects.filter((e) => e.type === 'hint').length, 1);
	assert.equal(effects.find((e) => e.type === 'explain')?.gaveBackMs, 0);
	assert.deepEqual(clockOf(state, at(900_000)), {
		phase: 'untimed',
		remainingMs: null,
		limitMs: 45_000,
		usedMs: 897_000,
	});
});
test('a state read back from storage is checked before it is trusted', () => {
	const live = play([begin(), { type: 'typed', ms: 5000, draft: 'py' }]).state;
	const locked = play([
		begin(),
		...answer('python', accept(python), 5000, 1),
	]).state;
	const done = play([
		begin({ n: 1 }),
		...answer('python', accept(python), 5000, 1),
		{ type: 'next', ms: 6000 },
	]).state;
	for (const good of [live, locked, done])
		assert.ok(isRoundState(JSON.parse(JSON.stringify(good))));
	const copy = () => JSON.parse(JSON.stringify(live));
	const clone = (state: RoundState) => JSON.parse(JSON.stringify(state));
	const broken: unknown[] = [
		null,
		'x',
		{},
		{ ...copy(), v: 2 },
		{ ...copy(), round: 'easy' },
		{ ...copy(), day: '20800' },
		{ ...copy(), prompts: [] },
		{ ...copy(), live: null },
		{ ...copy(), rejected: [1] },
		{
			...copy(),
			results: [
				{
					kind: 'answer',
					id: 'a',
					label: 'A',
					bits: 9,
					typed: 'a',
					corrected: false,
				},
			],
		},
		{
			...copy(),
			results: [
				{ kind: 'miss', typed: '' },
				{ kind: 'miss', typed: '' },
				{ kind: 'miss', typed: '' },
			],
		},
		{ ...copy(), live: { ...copy().live, draft: 7 } },
		{
			...copy(),
			live: {
				...copy().live,
				timer: { anchor: { wall: null, mono: 0, session: 's1' }, base: 0 },
			},
		},
		(() => {
			const bad = clone(done);
			delete bad.live;
			return bad;
		})(),
		(() => {
			const bad = clone(locked);
			delete bad.live;
			return bad;
		})(),
		{ ...clone(done), live: undefined },
		{
			...copy(),
			results: [
				{ kind: 'miss', typed: '' },
				{ kind: 'miss', typed: '' },
			],
		},
		{ ...clone(locked), results: [] },
		{ ...clone(done), results: [] },
		{
			...clone(done),
			results: [...clone(done).results, { kind: 'miss', typed: '' }],
		},
	];
	for (const bad of broken)
		assert.equal(isRoundState(bad), false, JSON.stringify(bad));
});
test('restore leaves a locked or finished round alone and never throws', () => {
	const locked = play([
		begin(),
		...answer('python', accept(python), 5000, 1),
	]).state;
	const done = play([
		begin({ n: 1 }),
		...answer('python', accept(python), 5000, 1),
		{ type: 'next', ms: 6000 },
	]).state;
	assert.equal(restore(locked, at(99_000, 's2')), locked);
	assert.equal(restore(done, at(99_000, 's2')), done);
	const bare = JSON.parse(JSON.stringify(done));
	delete bare.live;
	assert.doesNotThrow(() => restore(bare, at(99_000, 's2')));
});
