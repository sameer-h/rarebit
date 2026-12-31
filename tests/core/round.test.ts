import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Candidate } from '../../src/core/match/judge.ts';
import { reduce, totalOf } from '../../src/core/round.ts';
import {
	accept,
	ambiguous,
	answer,
	at,
	begin,
	confirm,
	perl,
	play,
	python,
	reject,
	type Step,
} from './round-helpers.ts';

test('start shows the first prompt and asks for a save', () => {
	const { state, effects } = play([begin()]);
	assert.equal(state.phase, 'live');
	assert.deepEqual(state.results, []);
	assert.deepEqual(effects, [{ type: 'shown', prompt: 0 }, { type: 'save' }]);
});
test('an exact answer locks at once', () => {
	const { state, effects } = play([
		begin(),
		...answer(' python ', accept(python), 5000, 1),
	]);
	assert.equal(state.phase, 'locked');
	assert.equal(state.live, null);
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
	assert.deepEqual(effects.slice(2), [
		{ type: 'judge', seq: 1, prompt: 0, input: 'python', final: false },
		{ type: 'locked', prompt: 0, result: state.results[0] },
		{ type: 'save' },
	]);
});
test('a near miss asks first and locks on a second Enter', () => {
	const asked = play([begin(), ...answer('pyhton', confirm(python), 5000, 1)]);
	assert.equal(asked.state.phase, 'live');
	assert.deepEqual(asked.effects.at(-1), {
		type: 'ask',
		input: 'pyhton',
		answer: python,
	});
	const { state } = play([{ type: 'submit', ms: 6000 }], asked.state);
	assert.deepEqual(state.results, [
		{
			kind: 'answer',
			id: 'python',
			label: 'Python',
			bits: 1,
			typed: 'pyhton',
			corrected: false,
		},
	]);
});
test('changing the text withdraws the question', () => {
	const asked = play([begin(), ...answer('pyhton', confirm(python), 5000, 1)]);
	const { state, effects } = play(
		[
			{ type: 'typed', ms: 6000, draft: 'pyhtonx' },
			{ type: 'submit', ms: 6100 },
		],
		asked.state,
	);
	assert.equal(state.phase, 'live');
	assert.deepEqual(effects, [
		{ type: 'judge', seq: 2, prompt: 0, input: 'pyhtonx', final: false },
	]);
});
test('an ambiguous answer offers a choice, and only an offered answer can be picked', () => {
	const offered = play([
		begin(),
		...answer('p', ambiguous(python, perl), 5000, 1),
	]);
	assert.deepEqual(offered.effects.at(-1), {
		type: 'choose',
		input: 'p',
		answers: [python, perl],
	});
	assert.equal(
		play([{ type: 'pick', ms: 6000, id: 'ruby' }], offered.state).state.phase,
		'live',
	);
	const { state } = play(
		[{ type: 'pick', ms: 6000, id: 'perl' }],
		offered.state,
	);
	assert.deepEqual(state.results, [
		{
			kind: 'answer',
			id: 'perl',
			label: 'Perl',
			bits: 5,
			typed: 'p',
			corrected: false,
		},
	]);
});
test('a rejected answer can be retried, and each rejected text is kept once, twelve at most', () => {
	const once = play([begin(), ...answer('htlm', reject, 5000, 1)]);
	assert.equal(once.state.phase, 'live');
	assert.deepEqual(once.effects.slice(-2), [
		{ type: 'rejected', input: 'htlm' },
		{ type: 'save' },
	]);
	const twice = play(answer('htlm', reject, 6000, 2), once.state);
	assert.deepEqual(twice.state.rejected, ['htlm']);
	let state = twice.state;
	for (let i = 0; i < 20; i++)
		state = play(answer(`x${i}`, reject, 7000 + i * 100, 3 + i), state).state;
	assert.equal(state.rejected.length, 12);
	assert.equal(state.rejected[11], 'x10');
});
test('Enter on an empty box, or while an answer is being judged, does nothing', () => {
	const empty = play([
		begin(),
		{ type: 'typed', ms: 5000, draft: '   ' },
		{ type: 'submit', ms: 5100 },
	]);
	assert.deepEqual(empty.types, ['shown', 'save']);
	const waiting = play([
		begin(),
		{ type: 'typed', ms: 5000, draft: 'python' },
		{ type: 'submit', ms: 5100 },
		{ type: 'submit', ms: 5200 },
	]);
	assert.deepEqual(waiting.types, ['shown', 'save', 'judge']);
});
test('a verdict for an old request is ignored', () => {
	const waiting = play([
		begin(),
		{ type: 'typed', ms: 5000, draft: 'python' },
		{ type: 'submit', ms: 5100 },
	]);
	const stale = play(
		[{ type: 'verdict', ms: 5200, seq: 7, verdict: accept(python) }],
		waiting.state,
	);
	assert.equal(stale.state.phase, 'live');
	assert.deepEqual(stale.effects, []);
});
test('the colour stage steps up at 2, 4 and 8 bits', () => {
	const bits = (n: number): Candidate => ({
		id: `b${n}`,
		label: `B${n}`,
		bits: n,
	});
	const { effects } = play([
		begin({ n: 4 }),
		...answer('a', accept(bits(1)), 5000, 1),
		{ type: 'next', ms: 6000 },
		...answer('b', accept(bits(1)), 11_000, 2),
		{ type: 'next', ms: 12_000 },
		...answer('c', accept(bits(2)), 17_000, 3),
		{ type: 'next', ms: 18_000 },
		...answer('d', accept(bits(4)), 23_000, 4),
	]);
	assert.deepEqual(
		effects.filter((e) => e.type === 'stage'),
		[
			{ type: 'stage', from: 0, to: 1 },
			{ type: 'stage', from: 1, to: 2 },
			{ type: 'stage', from: 2, to: 3 },
		],
	);
});
test('next shows the following prompt', () => {
	const first = play([
		begin(),
		...answer('perl', accept(perl), 5000, 1),
		{ type: 'next', ms: 6000 },
	]);
	assert.equal(first.state.phase, 'live');
	assert.deepEqual(first.effects.slice(-2), [
		{ type: 'shown', prompt: 1 },
		{ type: 'save' },
	]);
});
test('the last answer finishes the round at once, with its total and rank', () => {
	const first = play([
		begin(),
		...answer('perl', accept(perl), 5000, 1),
		{ type: 'next', ms: 6000 },
	]);
	const done = play(
		[...answer('python', accept(python), 11_000, 2)],
		first.state,
	);
	assert.equal(done.state.phase, 'done');
	assert.equal(done.state.live, null);
	assert.equal(totalOf(done.state), 6);
	assert.deepEqual(done.types.slice(-3), ['locked', 'finished', 'save']);
	assert.deepEqual(done.effects.at(-2), {
		type: 'finished',
		total: 6,
		rank: 4,
	});
	const after = play([{ type: 'next', ms: 12_000 }], done.state);
	assert.deepEqual([after.state, after.effects], [done.state, []]);
});
test('a state an older build saved as locked with every result moves to done on next', () => {
	const done = play([
		begin({ n: 1 }),
		...answer('python', accept(python), 5000, 1),
	]).state;
	const older = { ...done, phase: 'locked' as const };
	const moved = play([{ type: 'next', ms: 6000 }], older);
	assert.equal(moved.state.phase, 'done');
	assert.equal(moved.state.live, null);
	assert.deepEqual(moved.effects, [
		{ type: 'finished', total: 1, rank: 1 },
		{ type: 'save' },
	]);
});
test('skip gives a miss in a relaxed round and does nothing in a timed one', () => {
	const relaxed = play([
		begin({ relaxed: true }),
		{ type: 'typed', ms: 5000, draft: 'pyt' },
		{ type: 'skip', ms: 6000 },
	]);
	assert.deepEqual(relaxed.state.results, [{ kind: 'miss', typed: 'pyt' }]);
	assert.equal(play([begin(), { type: 'skip', ms: 6000 }]).state.phase, 'live');
});
test('an event that makes no sense in the current phase changes nothing', () => {
	const live = play([begin()]).state;
	const idle: Step[] = [
		{ type: 'next', ms: 100 },
		{ type: 'pick', ms: 100, id: 'python' },
		{ type: 'verdict', ms: 100, seq: 1, verdict: reject },
	];
	for (const step of idle) {
		const r = play([step], live);
		assert.deepEqual(r.state, live);
		assert.deepEqual(r.effects, []);
	}
	const done = play([
		begin({ n: 1 }),
		...answer('python', accept(python), 5000, 1),
		{ type: 'next', ms: 6000 },
	]).state;
	const late: Step[] = [
		{ type: 'typed', ms: 7000, draft: 'x' },
		{ type: 'submit', ms: 7000 },
		{ type: 'next', ms: 7000 },
		{ type: 'tick', ms: 99_000 },
		{ type: 'close', ms: 99_000 },
	];
	for (const step of late) assert.deepEqual(play([step], done).state, done);
	assert.deepEqual(reduce(null, { type: 'tick', at: at(0) }), {
		state: null,
		effects: [],
	});
	assert.deepEqual(play([begin()], live).state, live);
});
test('the text kept from the box is cut to 80 characters', () => {
	const { state } = play([
		begin(),
		{ type: 'typed', ms: 5000, draft: 'x'.repeat(200) },
	]);
	assert.equal(state.live?.draft.length, 80);
});
