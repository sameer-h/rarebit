import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fixtureContent } from '../../src/content/fixture.ts';
import { cardOf, roundNumber, summaryOf } from '../../src/game/views.ts';
import type { ContentSource, RevealContent } from '../../src/ports/content.ts';
import { dump, memoryStore } from '../core/save-helpers.ts';
import { prompts, rounds, setup } from './helpers.ts';

test('a round from Start to the summary: statuses, the result on show, and the record', async () => {
	const t = setup();
	await t.game.open();
	assert.deepEqual(
		[t.game.slot('standard').status, t.game.slot('hard').status],
		['new', 'new'],
	);
	assert.equal(await t.game.start('standard', false), true);
	let sum = 0;
	for (let i = 0; i < 6; i++) {
		assert.deepEqual(
			[t.game.slot('standard').status, t.game.slot('standard').showing],
			['live', null],
		);
		sum += await t.answer('standard', 1);
		assert.equal(t.game.slot('standard').showing, i);
		if (i < 5) await t.game.dismiss('standard');
	}
	const last = t.game.slot('standard');
	assert.deepEqual(
		[last.status, last.state?.phase, last.record?.total],
		['live', 'done', sum],
	);
	await t.game.dismiss('standard');
	const done = t.game.slot('standard');
	assert.deepEqual(
		[done.status, done.showing, done.answers?.answers.length],
		['done', null, 6],
	);
	assert.equal(t.game.slot('hard').status, 'new');
});

test('a reload at any moment carries on from the same place', async () => {
	const t = setup();
	await t.game.open();
	await t.game.start('hard', false);
	await t.game.send('hard', { type: 'typed', draft: 'quick' });
	await t.game.send('hard', { type: 'hide' });
	const typing = await t.reopen();
	assert.deepEqual(
		[
			typing.slot('hard').status,
			typing.slot('hard').state?.live?.draft,
			typing.slot('hard').showing,
		],
		['live', 'quick', null],
	);
	await typing.send('hard', { type: 'typed', draft: 'quicksort' });
	await typing.send('hard', { type: 'submit' });
	const shown = await t.reopen();
	assert.deepEqual(
		[shown.slot('hard').status, shown.slot('hard').showing],
		['live', 0],
	);
	await shown.dismiss('hard');
	for (let i = 1; i < 6; i++) {
		await t.answerOn(shown, 'hard', 1);
		if (i < 5) await shown.dismiss('hard');
	}
	const after = await t.reopen();
	assert.deepEqual(
		[after.slot('hard').status, after.slot('hard').showing],
		['done', null],
	);
	assert.equal(after.save.history('hard').length, 1);
	assert.equal(await after.start('hard', false), false);
});

test('Start pressed twice starts one round', async () => {
	const t = setup();
	await t.game.open();
	const shown: number[] = [];
	t.game.listen((_, e) => {
		if (e.type === 'shown') shown.push(e.prompt);
	});
	const both = await Promise.all([
		t.game.start('standard', false),
		t.game.start('standard', false),
	]);
	assert.deepEqual([both, shown], [[true, false], [0]]);
});

test('the next day closes what was left and offers a new round', async () => {
	const t = setup();
	await t.game.open();
	await t.game.start('standard', false);
	await t.answer('standard', 1);
	assert.equal(t.game.stale(), false);
	t.setToday(20_805);
	assert.equal(t.game.stale(), false);
	assert.equal(t.game.slot('hard').status, 'new');
	const idle = setup({ store: memoryStore() });
	await idle.game.open();
	idle.setToday(20_805);
	assert.equal(idle.game.stale(), true);
	const next = await t.reopen();
	assert.equal(next.slot('standard').status, 'new');
	assert.deepEqual(
		next.save.history('standard').map((r) => [r.day, r.closed]),
		[[20_804, true]],
	);
	assert.equal(await next.start('standard', false), true);
});

test('content that cannot be loaded stops the round and destroys nothing', async () => {
	const t = setup();
	await t.game.open();
	await t.game.start('standard', false);
	const before = dump(t.store);
	const offline = setup({
		store: t.store,
		content: { play: async () => null, reveal: async () => null },
	});
	await offline.game.open();
	assert.equal(offline.game.slot('standard').status, 'unavailable');
	assert.equal(await offline.game.start('standard', false), false);
	assert.deepEqual(dump(t.store), before);
});

test('a saved round whose prompts are no longer the content is closed', async () => {
	const t = setup();
	await t.game.open();
	await t.game.start('standard', false);
	await t.answer('standard', 1);
	const moved = setup({
		store: t.store,
		content: fixtureContent(
			{ standard: [...rounds.standard].reverse(), hard: rounds.hard },
			prompts,
		),
	});
	await moved.game.open();
	const slot = moved.game.slot('standard');
	assert.deepEqual(
		[slot.status, slot.record?.closed, slot.state],
		['closed', true, null],
	);
});

test('a hint stays when an answer is then rejected, and both go when the prompt moves on', async () => {
	const t = setup();
	await t.game.open();
	await t.game.start('standard', false);
	t.clock.advance(30_000);
	await t.game.send('standard', { type: 'tick' });
	await t.game.send('standard', { type: 'typed', draft: 'zzzz' });
	await t.game.send('standard', { type: 'submit' });
	const slot = t.game.slot('standard');
	assert.deepEqual(
		[slot.hinted, slot.last],
		[true, { kind: 'rejected', input: 'zzzz' }],
	);
	await t.answer('standard', 1);
	assert.deepEqual(
		[t.game.slot('standard').hinted, t.game.slot('standard').last],
		[false, null],
	);
});

test('a slot is the same object until its round changes, and listeners hear each effect', async () => {
	const t = setup();
	await t.game.open();
	let changes = 0;
	t.game.subscribe(() => {
		changes += 1;
	});
	const a = t.game.slot('hard');
	assert.equal(t.game.slot('hard'), a);
	const locked: number[] = [];
	t.game.listen((round, e) => {
		if (round === 'hard' && e.type === 'locked' && e.result.kind === 'answer')
			locked.push(e.result.bits);
	});
	await t.game.start('hard', true);
	const bits = await t.answer('hard', 3);
	assert.notEqual(t.game.slot('hard'), a);
	assert.ok(changes >= 2);
	assert.deepEqual(locked, [bits]);
});

test('a round that Start finds already in play shows the result it was left on', async () => {
	const t = setup();
	await t.game.open();
	await t.game.start('standard', false);
	await t.answer('standard', 1);
	const real = fixtureContent(rounds, prompts);
	let offline = true;
	const flaky: ContentSource = {
		play: async (round, day) => (offline ? null : real.play(round, day)),
		reveal: (round, day) => real.reveal(round, day),
	};
	const later = setup({ store: t.store, content: flaky });
	await later.game.open();
	assert.equal(later.game.slot('standard').status, 'unavailable');
	offline = false;
	assert.equal(await later.game.start('standard', false), false);
	const slot = later.game.slot('standard');
	assert.deepEqual(
		[slot.status, slot.state?.phase, slot.showing],
		['live', 'locked', 0],
	);
});

test("a Start press that closes a round left from an earlier day goes on to start today's", async () => {
	const t = setup();
	await t.game.open();
	await t.game.start('standard', false);
	await t.answer('standard', 1);
	const real = fixtureContent(rounds, prompts);
	let offline = true;
	const flaky: ContentSource = {
		play: async (round, day) => (offline ? null : real.play(round, day)),
		reveal: (round, day) => real.reveal(round, day),
	};
	const next = setup({ store: t.store, content: flaky, today: 20_805 });
	await next.game.open();
	offline = false;
	assert.equal(await next.game.start('standard', false), true);
	const slot = next.game.slot('standard');
	assert.deepEqual(
		[slot.status, slot.state?.day, slot.state?.results.length],
		['live', 20_805, 0],
	);
	assert.deepEqual(
		next.game.save.history('standard').map((r) => [r.day, r.closed]),
		[[20_804, true]],
	);
});

test('content that fails outright is unavailable too, and nothing rejects', async () => {
	const t = setup({
		content: {
			play: async () => {
				throw new Error('net');
			},
			reveal: async () => null,
		},
	});
	await t.game.open();
	assert.deepEqual(
		[t.game.slot('standard').status, t.game.error],
		['unavailable', 'net'],
	);
	assert.equal(await t.game.start('standard', false), false);
});

test('a page left open across midnight finishes the round it began, and a new round takes the new day', async () => {
	const t = setup();
	await t.game.open();
	await t.game.start('standard', false);
	t.setToday(20_805);
	for (let i = 0; i < 6; i++) {
		await t.answer('standard', 1);
		if (i === 2) assert.equal(t.game.stale(), false);
		await t.game.dismiss('standard');
	}
	const done = t.game.slot('standard');
	assert.deepEqual([done.status, done.record?.day], ['done', 20_804]);
	assert.ok(
		summaryOf(done)?.share.includes(`#${roundNumber(20_804)}`),
		summaryOf(done)?.share,
	);
	assert.equal(t.game.stale(), true);
	assert.equal(t.game.slot('hard').status, 'new');
	assert.equal(await t.game.start('hard', false), true);
	assert.equal(t.game.slot('hard').state?.day, 20_805);
});

test('both rounds in play come back on a reopen, each on its own result, and nothing is rewritten', async () => {
	const t = setup();
	await t.game.open();
	await t.game.start('standard', false);
	await t.game.start('hard', false);
	await t.answer('standard', 1);
	await t.answer('hard', 1);
	await t.game.dismiss('hard');
	await t.answer('hard', 1);
	const before = t.store.data.get('rb.active.standard');
	assert.ok(before !== undefined);
	const again = await t.reopen();
	assert.deepEqual(
		[
			again.slot('standard').status,
			again.slot('standard').showing,
			again.slot('hard').status,
			again.slot('hard').showing,
		],
		['live', 0, 'live', 1],
	);
	assert.equal(t.store.data.get('rb.active.standard'), before);
});

test('a timer that ran out while away locks its prompt, and on the last prompt finishes the round once', async () => {
	const t = setup();
	await t.game.open();
	await t.game.start('hard', false);
	await t.answer('hard', 1);
	await t.game.dismiss('hard');
	t.clock.advance(120_000);
	t.clock.reload();
	const away = await t.reopen();
	const slot = away.slot('hard');
	assert.deepEqual(
		[slot.status, slot.state?.phase, slot.showing],
		['live', 'locked', 1],
	);
	const last = setup();
	await last.game.open();
	await last.game.start('hard', false);
	for (let i = 0; i < 5; i++) {
		await last.answer('hard', 1);
		await last.game.dismiss('hard');
	}
	last.clock.advance(120_000);
	last.clock.reload();
	const ended = await last.reopen();
	assert.deepEqual(
		[ended.slot('hard').status, ended.slot('hard').showing],
		['done', null],
	);
	assert.equal(ended.save.history('hard').length, 1);
	const twice = await last.reopen();
	assert.equal(twice.save.history('hard').length, 1);
});

test('a second game on the same store does not see what the first saved after it opened', async () => {
	const t = setup();
	await t.game.open();
	const other = await t.reopen();
	await t.game.start('standard', false);
	await t.answer('standard', 1);
	assert.ok(t.store.data.has('rb.active.standard'));
	assert.equal(other.slot('standard').status, 'new');
	assert.equal(other.save.active('standard'), null);
});

async function finished(round: 'standard' | 'hard') {
	const t = setup();
	await t.game.open();
	await t.game.start(round, false);
	for (let i = 0; i < 6; i++) {
		await t.answer(round, 1);
		await t.game.dismiss(round);
	}
	assert.equal(t.game.slot(round).status, 'done');
	return t;
}

test('a finished round whose play file cannot be fetched is still done, with its total and share', async () => {
	const t = await finished('standard');
	const share = summaryOf(t.game.slot('standard'))?.share;
	const before = dump(t.store);
	const offline = setup({
		store: t.store,
		content: { play: async () => null, reveal: async () => null },
	});
	await offline.game.open();
	const slot = offline.game.slot('standard');
	assert.equal(slot.status, 'done');
	const summary = summaryOf(slot);
	assert.ok(summary !== null);
	assert.equal(summary.share, share);
	assert.equal(summary.list, 'missing');
	assert.deepEqual(summary.prompts, []);
	const card = cardOf(slot, offline.game.save.history('standard'), 20_804);
	assert.equal(card.status, 'done');
	assert.ok(card.line.includes(String(slot.record?.total)), card.line);
	assert.notEqual(
		card.line,
		cardOf({ ...slot, status: 'unavailable' }, [], 20_804).line,
	);
	assert.equal(offline.game.slot('hard').status, 'unavailable');
	assert.deepEqual(dump(t.store), before);
});

test('a round in play whose play file cannot be fetched is unavailable, and its saved record is untouched', async () => {
	const t = setup();
	await t.game.open();
	await t.game.start('hard', false);
	await t.answer('hard', 1);
	const before = t.store.data.get('rb.active.hard');
	assert.ok(before !== undefined);
	const offline = setup({
		store: t.store,
		content: { play: async () => null, reveal: async () => null },
	});
	await offline.game.open();
	assert.equal(offline.game.slot('hard').status, 'unavailable');
	assert.equal(t.store.data.get('rb.active.hard'), before);
});

function heldReveals(base: ContentSource) {
	const waiting: {
		day: number;
		answer: (value: RevealContent | null) => void;
	}[] = [];
	const content: ContentSource = {
		play: (round, day) => base.play(round, day),
		reveal: (_round, day) =>
			new Promise((answer) => {
				waiting.push({ day, answer });
			}),
	};
	return { content, waiting };
}

const turns = async () => {
	for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r));
};

test('a list fetch that comes back empty does not replace a list an earlier fetch delivered', async () => {
	const t = await finished('standard');
	const base = fixtureContent(rounds, prompts);
	const list = await base.reveal('standard', 20_804);
	assert.ok(list !== null);
	const held = heldReveals(base);
	const again = setup({ store: t.store, content: held.content });
	const opening = again.game.open();
	await turns();
	const dismissing = again.game.dismiss('standard');
	await turns();
	assert.equal(held.waiting.length, 2);
	held.waiting[0]?.answer(list);
	await turns();
	held.waiting[1]?.answer(null);
	await Promise.all([opening, dismissing]);
	const slot = again.game.slot('standard');
	assert.deepEqual([slot.answers, slot.listMissing], [list, false]);
});

test('a list that arrives after the day has changed is discarded', async () => {
	const t = await finished('standard');
	const base = fixtureContent(rounds, prompts);
	const list = await base.reveal('standard', 20_804);
	assert.ok(list !== null);
	const held = heldReveals(base);
	const again = setup({ store: t.store, content: held.content });
	const opening = again.game.open();
	await turns();
	assert.deepEqual(
		held.waiting.map((w) => w.day),
		[20_804],
	);
	again.setToday(20_805);
	assert.equal(await again.game.start('standard', false), true);
	held.waiting[0]?.answer(list);
	await opening;
	const slot = again.game.slot('standard');
	assert.deepEqual(
		[slot.status, slot.state?.day, slot.answers],
		['live', 20_805, null],
	);
});
