import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { countWords } from '../../src/core/clock.ts';
import {
	createDriver,
	type Driver,
	type DriverPorts,
} from '../../src/core/driver.ts';
import {
	compilePrompt,
	type PromptSource,
} from '../../src/core/match/compile.ts';
import { createMatcher, type Verdict } from '../../src/core/match/judge.ts';
import {
	clockOf,
	type PromptInfo,
	type RoundState,
} from '../../src/core/round.ts';
import { openSave } from '../../src/core/save.ts';
import type { Judge } from '../../src/ports/judge.ts';
import { fakeClock } from '../game/helpers.ts';
import { memoryStore } from './save-helpers.ts';

const fixture = JSON.parse(
	readFileSync('tests/fixtures/match/prompts.json', 'utf8'),
) as Record<string, { text: string; match: PromptSource }>;
const names = ['languages', 'unix'];
const infos: PromptInfo[] = names.map((n) => ({
	id: n,
	words: countWords(fixture[n]?.text ?? ''),
}));
const matchers = names.map((n) =>
	createMatcher(
		compilePrompt((fixture[n] as { match: PromptSource }).match).prompt,
	),
);
const judge: Judge = {
	judge: (prompt, input) => (matchers[prompt] as (i: string) => Verdict)(input),
};
const DAY = 20_803;

function setup(over: Partial<DriverPorts> = {}, store = memoryStore()) {
	const clock = fakeClock();
	const seen: string[] = [];
	const save = openSave(store);
	const driver = createDriver({
		round: 'hard',
		clock,
		judge,
		save,
		onEffect: (e) => seen.push(e.type),
		...over,
	});
	return { clock, seen, save, store, driver };
}
async function playBoth(driver: Driver, clock: ReturnType<typeof fakeClock>) {
	clock.advance(5000);
	await driver.send({ type: 'typed', draft: 'python' });
	await driver.send({ type: 'submit' });
	await driver.send({ type: 'next' });
	await driver.send({ type: 'typed', draft: 'tuoch' });
	clock.advance(40_000);
	await driver.send({ type: 'tick' });
	await driver.send({ type: 'next' });
}
const finished = {
	day: DAY,
	total: 4,
	bits: [1, 3],
	ids: ['python', 'touch'],
	corrected: [false, true],
	relaxed: false,
	closed: false,
};

test('a round plays to the end, is saved along the way and recorded once', async () => {
	const { clock, seen, save, driver } = setup();
	assert.equal(await driver.start(DAY, false, infos), true);
	await playBoth(driver, clock);
	assert.deepEqual(seen, [
		'shown',
		'save',
		'judge',
		'locked',
		'save',
		'shown',
		'save',
		'judge',
		'locked',
		'stage',
		'finished',
		'save',
	]);
	assert.equal(driver.state?.phase, 'done');
	assert.deepEqual(save.history('hard'), [finished]);
	assert.equal(save.active('hard')?.phase, 'done');
});
test('a judge that answers later is waited for', async () => {
	const slow: Judge = {
		judge: (prompt, input) =>
			new Promise((resolve) =>
				setTimeout(() => resolve(judge.judge(prompt, input)), 5),
			),
	};
	const { driver } = setup({ judge: slow });
	await driver.start(DAY, false, infos);
	await driver.send({ type: 'typed', draft: 'python' });
	await driver.send({ type: 'submit' });
	assert.equal(driver.state?.phase, 'locked');
});
test('a judge that throws, or whose promise fails, counts as a rejection', async () => {
	const failing: Judge[] = [
		{
			judge: () => {
				throw new Error('down');
			},
		},
		{ judge: () => Promise.reject(new Error('down')) },
	];
	for (const bad of failing) {
		const { driver, seen } = setup({ judge: bad });
		await driver.start(DAY, false, infos);
		await driver.send({ type: 'typed', draft: 'python' });
		await driver.send({ type: 'submit' });
		assert.equal(driver.state?.phase, 'live');
		assert.deepEqual(seen.slice(-2), ['rejected', 'save']);
	}
});
test('a reload carries on with the same prompt, text and clock', async () => {
	const { clock, store, driver } = setup();
	await driver.start(DAY, false, infos);
	clock.advance(9000);
	await driver.send({ type: 'typed', draft: 'py' });
	clock.advance(1000);
	await driver.send({ type: 'tick' });
	clock.reload();
	clock.advance(5000);
	const again = createDriver({
		round: 'hard',
		clock,
		judge,
		save: openSave(store),
	});
	assert.equal(await again.resume(DAY), 'live');
	assert.equal(again.state?.live?.draft, 'py');
	assert.equal(
		clockOf(again.state as RoundState, clock.now()).remainingMs,
		18_000,
	);
});
test('a reload after the deadline judges the text that was saved', async () => {
	const { clock, store, driver } = setup();
	await driver.start(DAY, false, infos);
	await driver.send({ type: 'typed', draft: 'python' });
	await driver.send({ type: 'submit' });
	await driver.send({ type: 'next' });
	clock.advance(5000);
	await driver.send({ type: 'typed', draft: 'tuoch' });
	clock.advance(1000);
	await driver.send({ type: 'tick' });
	clock.reload();
	clock.advance(60_000);
	const again = createDriver({
		round: 'hard',
		clock,
		judge,
		save: openSave(store),
	});
	assert.equal(await again.resume(DAY), 'done');
	assert.equal(again.state?.phase, 'done');
	assert.deepEqual(again.state?.results[1], {
		kind: 'answer',
		id: 'touch',
		label: 'touch',
		bits: 3,
		typed: 'tuoch',
		corrected: true,
	});
});
test('opening on a later day closes the earlier round and frees the day', async () => {
	const { clock, store, driver } = setup();
	await driver.start(DAY, false, infos);
	await driver.send({ type: 'typed', draft: 'python' });
	await driver.send({ type: 'submit' });
	await driver.send({ type: 'next' });
	await driver.send({ type: 'typed', draft: 'ls -' });
	clock.advance(1000);
	await driver.send({ type: 'tick' });
	clock.reload();
	clock.advance(86_400_000);
	const save = openSave(store);
	const next = createDriver({ round: 'hard', clock, judge, save });
	assert.equal(await next.resume(DAY + 1), 'closed');
	assert.equal(next.state, null);
	assert.equal(save.active('hard'), null);
	assert.deepEqual(save.history('hard'), [
		{
			day: DAY,
			total: 1,
			bits: [1, 0],
			ids: ['python', null],
			corrected: [false, false],
			relaxed: false,
			closed: true,
		},
	]);
	assert.equal(await next.start(DAY + 1, false, infos), true);
});
test('a day can be started once', async () => {
	const { clock, store, driver } = setup();
	assert.equal(await driver.start(DAY, false, infos), true);
	assert.equal(await driver.start(DAY, false, infos), false);
	const other = createDriver({
		round: 'hard',
		clock,
		judge,
		save: openSave(store),
	});
	assert.equal(await other.start(DAY, false, infos), false);
	assert.equal(await other.resume(DAY), 'live');
	await playBoth(other, clock);
	const after = createDriver({
		round: 'hard',
		clock,
		judge,
		save: openSave(store),
	});
	assert.equal(await after.resume(DAY), 'done');
	assert.equal(await after.start(DAY, false, infos), false);
});
test('a finished round belongs to the day it started, whatever day the game is opened next', async () => {
	const { clock, store, driver } = setup();
	await driver.start(DAY, false, infos);
	await playBoth(driver, clock);
	const save = openSave(store);
	const tomorrow = createDriver({ round: 'hard', clock, judge, save });
	assert.equal(await tomorrow.resume(DAY + 1), 'none');
	assert.equal(save.active('hard'), null);
	assert.deepEqual(save.history('hard'), [finished]);
	assert.equal(await tomorrow.start(DAY + 1, false, infos), true);
});
test('a store that cannot be written still lets the round finish', async () => {
	const store = memoryStore();
	store.fail(true);
	const { clock, save, driver } = setup({}, store);
	await driver.start(DAY, false, infos);
	await playBoth(driver, clock);
	assert.equal(driver.state?.phase, 'done');
	assert.equal(save.mode, 'memory');
	assert.deepEqual(save.history('hard'), [finished]);
	assert.equal(store.data.size, 0);
});
test('a save never holds an older state than the driver', async () => {
	const { clock, seen, save, driver } = setup();
	await driver.start(DAY, false, infos);
	await driver.send({ type: 'typed', draft: 'python' });
	clock.advance(60_000);
	await driver.send({ type: 'hide' });
	assert.deepEqual(seen, ['shown', 'save', 'judge', 'save', 'locked', 'save']);
	assert.equal(driver.state?.phase, 'locked');
	assert.deepEqual(save.active('hard'), driver.state);
});
test('events sent without waiting are still handled in order', async () => {
	const slow: Judge = {
		judge: (prompt, input) =>
			new Promise((resolve) =>
				setTimeout(() => resolve(judge.judge(prompt, input)), 5),
			),
	};
	const { driver, seen } = setup({ judge: slow });
	await driver.start(DAY, false, infos);
	await Promise.all([
		driver.send({ type: 'typed', draft: 'python' }),
		driver.send({ type: 'submit' }),
		driver.send({ type: 'next' }),
	]);
	assert.equal(driver.state?.phase, 'live');
	assert.equal(driver.state?.results.length, 1);
	assert.deepEqual(seen, [
		'shown',
		'save',
		'judge',
		'locked',
		'save',
		'shown',
		'save',
	]);
});
test('a listener that throws does not stop the round, and the error is reported', async () => {
	const errors: unknown[] = [];
	const { driver, save } = setup({
		onEffect: (e) => {
			if (e.type === 'save') throw new Error('listener');
		},
		onError: (error) => errors.push(error),
	});
	await driver.start(DAY, false, infos);
	await driver.send({ type: 'typed', draft: 'python' });
	await driver.send({ type: 'submit' });
	assert.equal(driver.state?.phase, 'locked');
	assert.equal(save.active('hard')?.phase, 'locked');
	assert.ok(errors.length >= 1);

	const judgeErrors: unknown[] = [];
	const bad: Judge = {
		judge: () => {
			throw new Error('down');
		},
	};
	const other = setup({
		judge: bad,
		onError: (error) => judgeErrors.push(error),
	});
	await other.driver.start(DAY, false, infos);
	await other.driver.send({ type: 'typed', draft: 'python' });
	await other.driver.send({ type: 'submit' });
	assert.equal(other.driver.state?.phase, 'live');
	assert.equal(judgeErrors.length, 1);
});
test('a finished round from an earlier day is cleared, and the same driver can start the new day', async () => {
	const { clock, save, driver } = setup();
	await driver.start(DAY, false, infos);
	await playBoth(driver, clock);
	assert.equal(await driver.resume(DAY + 1), 'none');
	assert.equal(driver.state, null);
	assert.equal(save.active('hard'), null);
	assert.equal(await driver.start(DAY + 1, false, infos), true);
});
test('a round saved for a later day is kept, not closed', async () => {
	const { clock, store, driver } = setup();
	await driver.start(DAY + 1, false, infos);
	await driver.send({ type: 'typed', draft: 'py' });
	const save = openSave(store);
	const second = createDriver({ round: 'hard', clock, judge, save });
	assert.equal(await second.resume(DAY), 'live');
	assert.deepEqual(save.history('hard'), []);
	assert.equal(save.active('hard')?.day, DAY + 1);
	assert.equal(await second.start(DAY, false, infos), false);
	await playBoth(second, clock);
	const third = createDriver({
		round: 'hard',
		clock,
		judge,
		save: openSave(store),
	});
	assert.equal(await third.resume(DAY), 'none');
	assert.equal(openSave(store).active('hard'), null);
	assert.deepEqual(
		openSave(store)
			.history('hard')
			.map((r) => r.day),
		[DAY + 1],
	);
	assert.equal(await third.start(DAY, false, infos), true);
});
test('a start with no prompts is refused', async () => {
	const { save, driver } = setup();
	assert.equal(await driver.start(DAY, false, []), false);
	assert.deepEqual([driver.state, save.active('hard')], [null, null]);
});

test('a saved round whose prompts are not the content given is closed, not carried on', async () => {
	const { clock, store, driver } = setup();
	await driver.start(DAY, false, infos);
	await driver.send({ type: 'typed', draft: 'python' });
	await driver.send({ type: 'submit' });
	const same = createDriver({
		round: 'hard',
		clock,
		judge,
		save: openSave(store),
	});
	assert.equal(await same.resume(DAY, ['languages', 'unix']), 'live');
	const other = createDriver({
		round: 'hard',
		clock,
		judge,
		save: openSave(store),
	});
	assert.equal(await other.resume(DAY, ['languages', 'git']), 'closed');
	assert.equal(other.state, null);
	const after = openSave(store);
	assert.equal(after.active('hard'), null);
	assert.deepEqual(
		after.history('hard').map((r) => [r.day, r.total, r.closed]),
		[[DAY, 1, true]],
	);
});

test('a fully answered round an older build left on its last result is recorded as finished', async () => {
	const { clock, store, driver } = setup();
	await driver.start(DAY, false, infos);
	await playBoth(driver, clock);
	const done = openSave(store).active('hard');
	store.setItem('rb.active.hard', JSON.stringify({ ...done, phase: 'locked' }));
	store.setItem('rb.history.hard', '[]');
	const later = createDriver({
		round: 'hard',
		clock,
		judge,
		save: openSave(store),
	});
	assert.equal(await later.resume(DAY + 1), 'none');
	assert.deepEqual(openSave(store).history('hard'), [finished]);
	assert.equal(openSave(store).active('hard'), null);
});
test('resume leaves a round in play alone', async () => {
	const { driver, save } = setup();
	await driver.start(DAY, false, infos);
	await driver.send({ type: 'typed', draft: 'py' });
	assert.equal(await driver.resume(DAY + 5), 'live');
	assert.equal(driver.state?.live?.draft, 'py');
	assert.deepEqual(save.history('hard'), []);
});

test('a round played past midnight keeps its score when another page opens before it ends', async () => {
	const { clock, store, driver } = setup();
	await driver.start(DAY, false, infos);
	clock.advance(5000);
	await driver.send({ type: 'typed', draft: 'python' });
	await driver.send({ type: 'submit' });
	const home = createDriver({
		round: 'hard',
		clock: fakeClock(),
		judge,
		save: openSave(store),
	});
	assert.equal(await home.resume(DAY + 1), 'closed');
	assert.equal(openSave(store).history('hard')[0]?.closed, true);
	await driver.send({ type: 'next' });
	await driver.send({ type: 'typed', draft: 'tuoch' });
	clock.advance(40_000);
	await driver.send({ type: 'tick' });
	await driver.send({ type: 'next' });
	assert.deepEqual(openSave(store).history('hard'), [finished]);
});

test('a round in play is dropped when its day already has a record', async () => {
	const { store, save, driver } = setup();
	await driver.start(DAY, false, infos);
	assert.ok(store.data.has('rb.active.hard'));
	save.addDay('hard', finished);
	const history = store.data.get('rb.history.hard');
	const other = openSave(store);
	const again = createDriver({
		round: 'hard',
		clock: fakeClock(),
		judge,
		save: other,
	});
	assert.equal(await again.resume(DAY, ['languages', 'unix']), 'none');
	assert.equal(again.state, null);
	assert.equal(store.data.has('rb.active.hard'), false);
	assert.equal(store.data.get('rb.history.hard'), history);
});
