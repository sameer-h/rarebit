import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fixtureContent } from '../../src/content/fixture.ts';
import type { DayRecord } from '../../src/core/history.ts';
import type { RoundState } from '../../src/core/round.ts';
import { rankOf, stageOf } from '../../src/core/score.ts';
import { createGame } from '../../src/game/session.ts';
import {
	backOf,
	cardOf,
	promptOf,
	roundNumber,
	streakOf,
	summaryOf,
} from '../../src/game/views.ts';
import type { ContentSource, RevealContent } from '../../src/ports/content.ts';
import { strings } from '../../src/theme.ts';
import {
	fakeClock,
	JAVA_LINE,
	lined,
	prompts,
	rounds,
	setup,
} from './helpers.ts';

test('a live prompt, its notes, and a result on show', async () => {
	const t = setup();
	await t.game.open();
	assert.equal(promptOf(t.game.slot('standard'), t.clock.now(), null), null);
	await t.game.start('standard', false);
	const live = promptOf(t.game.slot('standard'), t.clock.now(), null);
	assert.deepEqual(
		[
			live?.index,
			live?.of,
			live?.text,
			live?.count,
			live?.locked,
			live?.lights,
			live?.stage,
			live?.result,
			live?.last,
		],
		[0, 6, 'Name a programming language', 25, false, 0, 0, null, false],
	);
	assert.deepEqual(live?.timer, { seconds: 45, total: 45 });
	await t.game.send('standard', { type: 'typed', draft: 'pyhton' });
	await t.game.send('standard', { type: 'submit' });
	assert.deepEqual(
		promptOf(t.game.slot('standard'), t.clock.now(), null)?.notes,
		[{ kind: 'ask', text: 'Did you mean Python? Press Enter again.' }],
	);
	await t.game.send('standard', { type: 'submit' });
	const slot = t.game.slot('standard');
	const shown = (lit: number | null) => promptOf(slot, t.clock.now(), lit);
	assert.deepEqual(
		[
			shown(null)?.locked,
			shown(null)?.timer,
			shown(null)?.draft,
			shown(null)?.result,
		],
		[true, null, 'pyhton', 'Python: 1 of 8 bits'],
	);
	assert.deepEqual(
		[shown(0)?.lights, shown(1)?.lights, shown(9)?.lights, shown(null)?.lights],
		[0, 1, 1, 1],
	);
});

test('the streak counts a round in play today, and a gap ends it', () => {
	const day = (d: number) => ({ day: d }) as DayRecord;
	const playing = { day: 20_804 } as RoundState;
	assert.equal(streakOf([day(20_802), day(20_803)], playing, 20_804), 3);
	assert.equal(streakOf([day(20_802), day(20_803)], null, 20_804), 2);
	assert.equal(streakOf([], playing, 20_804), 1);
	assert.equal(streakOf([day(20_801)], null, 20_804), 0);
});

test('a card says where its round stands', async () => {
	const t = setup();
	await t.game.open();
	const card = () =>
		cardOf(t.game.slot('standard'), t.game.save.history('standard'), 20_804);
	assert.deepEqual(card(), {
		round: 'standard',
		status: 'new',
		stage: 3,
		line: 'Not played today',
		streak: 0,
		action: 'Play',
	});
	await t.game.start('standard', false);
	const bits = await t.answer('standard', 3);
	assert.deepEqual(
		[card().status, card().line, card().action, card().streak, card().stage],
		['live', '1 of 6 answered', 'Continue', 1, stageOf(bits)],
	);
});

test('the summary has the share string and every answer in groups, rarest first', async () => {
	const t = setup();
	await t.game.open();
	assert.equal(summaryOf(t.game.slot('hard')), null);
	await t.game.start('hard', false);
	const bits: number[] = [];
	for (let i = 0; i < 6; i++) {
		bits.push(await t.answer('hard', 1));
		await t.game.dismiss('hard');
	}
	const s = summaryOf(t.game.slot('hard'));
	assert.ok(s);
	const total = bits.reduce((a, b) => a + b, 0);
	assert.deepEqual(
		[s.total, s.closed, s.prompts.length],
		[`${total} / 48`, false, 6],
	);
	assert.equal(s.list, 'ready');
	const launch = Date.UTC(2026, 11, 19) / 86_400_000;
	assert.equal(strings.launch, '2026-12-19');
	assert.ok(
		s.share.startsWith(
			`${strings.name} #${20_804 - launch + 1} · Hard · ${total}/48\n`,
		),
	);
	const first = s.prompts[0];
	assert.ok(first);
	assert.equal(first.text, 'Name a sorting algorithm');
	const order = first.groups.map((g) => g.bits);
	assert.deepEqual(
		order,
		[...order].sort((a, b) => b - a),
	);
	assert.equal(first.groups.flatMap((g) => g.answers).length, 18);
	assert.equal(first.count, 18);
	assert.ok(
		s.prompts.every(
			(p) =>
				p.count === p.groups.flatMap((g) => g.answers).length && p.count > 0,
		),
	);
	assert.ok(
		first.groups.some((g) =>
			g.answers.some((a) => a.label === first.yours?.label),
		),
	);
	assert.equal(roundNumber(launch), 1);
});

test('the time given back is shown as a number of seconds, and left out when it rounds to nothing', () => {
	assert.equal(backOf(3000), '3');
	assert.equal(backOf(1234), '1.2');
	assert.equal(backOf(2500), '2.5');
	assert.equal(backOf(772.6), '0.8');
	assert.equal(backOf(40), '');
	assert.equal(backOf(0.0007), '');
	assert.equal(backOf(Number.NaN), '');
	assert.equal(backOf(-5), '');
});

test('an answer the clock corrected shows what was typed and what it became', async () => {
	const t = setup();
	await t.game.open();
	await t.game.start('standard', false);
	await t.game.send('standard', { type: 'typed', draft: 'pyhton' });
	t.clock.advance(60_000);
	await t.game.send('standard', { type: 'tick' });
	const view = promptOf(t.game.slot('standard'), t.clock.now(), null);
	assert.deepEqual(
		[view?.locked, view?.result],
		[true, 'pyhton → Python: 1 of 8 bits'],
	);
});

test('a hint, a rejection and a question show together, in that order', async () => {
	const t = setup();
	await t.game.open();
	await t.game.start('standard', false);
	await t.game.send('standard', { type: 'typed', draft: 'zzqx' });
	await t.game.send('standard', { type: 'submit' });
	t.clock.advance(26_000);
	await t.game.send('standard', { type: 'tick' });
	await t.game.send('standard', { type: 'typed', draft: 'pyhton' });
	await t.game.send('standard', { type: 'submit' });
	const view = promptOf(t.game.slot('standard'), t.clock.now(), null);
	assert.deepEqual(view?.notes, [
		{ kind: 'hint', text: 'Hint: starts with J, 4 letters' },
		{ kind: 'rejected', text: 'Not on the list: zzqx' },
		{ kind: 'ask', text: 'Did you mean Python? Press Enter again.' },
	]);
});

test('an ambiguous answer offers choices, and picking one locks it', async () => {
	const t = setup();
	await t.game.open();
	await t.game.start('standard', false);
	await t.game.send('standard', {
		type: 'typed',
		draft: 'java and javascript',
	});
	await t.game.send('standard', { type: 'submit' });
	const offered = promptOf(t.game.slot('standard'), t.clock.now(), null);
	assert.ok(offered && offered.choices.length > 1);
	assert.equal(offered.locked, false);
	assert.equal(offered.result, null);
	const labels = offered.choices.map((c) => c.label);
	assert.ok(labels.includes('Java') && labels.includes('JavaScript'));
	const pick = offered.choices.find((c) => c.label === 'JavaScript');
	assert.ok(pick);
	await t.game.send('standard', { type: 'pick', id: pick.id });
	const view = promptOf(t.game.slot('standard'), t.clock.now(), null);
	assert.equal(view?.locked, true);
	assert.ok(view?.result?.startsWith('JavaScript: '));
});

test('running out of time with nothing typed shows a miss', async () => {
	const t = setup();
	await t.game.open();
	await t.game.start('standard', false);
	t.clock.advance(60_000);
	await t.game.send('standard', { type: 'tick' });
	const view = promptOf(t.game.slot('standard'), t.clock.now(), null);
	assert.deepEqual(
		[view?.locked, view?.result, view?.lights, view?.notes, view?.timer],
		[true, 'No answer.', 0, [], null],
	);
});

test('a relaxed round has no timer while a prompt is live', async () => {
	const t = setup();
	await t.game.open();
	await t.game.start('standard', true);
	const view = promptOf(t.game.slot('standard'), t.clock.now(), null);
	assert.deepEqual([view?.locked, view?.timer], [false, null]);
});

test('the sixth result is on show before the round is done', async () => {
	const t = setup();
	await t.game.open();
	await t.game.start('standard', false);
	let total = 0;
	for (let i = 0; i < 6; i++) {
		total += await t.answer('standard', 2);
		if (i < 5) await t.game.dismiss('standard');
	}
	assert.equal(t.game.slot('standard').status, 'live');
	const view = promptOf(t.game.slot('standard'), t.clock.now(), null);
	assert.deepEqual([view?.index, view?.locked, view?.last], [5, true, true]);
	await t.game.dismiss('standard');
	const slot = t.game.slot('standard');
	assert.equal(promptOf(slot, t.clock.now(), null), null);
	const card = cardOf(slot, t.game.save.history('standard'), 20_804);
	assert.deepEqual(
		[card.status, card.action, card.line],
		['done', 'See your round', strings.home.done(total, 48, rankOf(total))],
	);
});

test('cards for a round that is loading or unavailable have no action', async () => {
	const t = setup();
	const loading = cardOf(t.game.slot('standard'), [], 20_804);
	assert.deepEqual(
		[loading.status, loading.line, loading.action],
		['loading', '', null],
	);
	const off = createGame({
		store: t.store,
		clock: fakeClock(),
		content: { play: async () => null, reveal: async () => null },
		today: () => 20_804,
	});
	await off.open();
	const card = cardOf(off.slot('standard'), [], 20_804);
	assert.deepEqual(
		[card.status, card.line, card.action],
		['unavailable', strings.notice.unavailable, null],
	);
});

test('a closed round has a card and a summary with the prompts not reached left empty', async () => {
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
	assert.equal(slot.status, 'closed');
	const card = cardOf(slot, moved.game.save.history('standard'), 20_804);
	assert.deepEqual(
		[card.line, card.action],
		['Closed early', 'See your round'],
	);
	const summary = summaryOf(slot);
	assert.ok(summary);
	assert.deepEqual([summary.closed, summary.prompts.length], [true, 6]);
	assert.deepEqual(
		summary.prompts.map((p) => p.yours),
		[null, null, null, null, null, null],
	);
});

type Hold = 'hold' | 'null' | 'throw' | 'pass';

function gatedList() {
	const inner = fixtureContent(rounds, prompts);
	const gate: { mode: Hold; release: (list: RevealContent | null) => void } = {
		mode: 'pass',
		release: () => {},
	};
	const content: ContentSource = {
		play: inner.play,
		reveal: (round, day) => {
			if (gate.mode === 'hold')
				return new Promise((resolve) => {
					gate.release = resolve;
				});
			if (gate.mode === 'throw') return Promise.reject(new Error('offline'));
			if (gate.mode === 'null') return Promise.resolve(null);
			return inner.reveal(round, day);
		},
	};
	return { gate, content };
}

const later = () => new Promise((resolve) => setImmediate(resolve));

async function finishHard(t: ReturnType<typeof setup>, last: () => void) {
	await t.game.open();
	await t.game.start('hard', true);
	for (let i = 0; i < 6; i++) {
		await t.game.send('hard', { type: 'skip' });
		if (i === 5) last();
		if (i < 5) await t.game.dismiss('hard');
	}
}

test('the list is loading while its fetch is open, missing when it comes back empty, ready on a later visit', async () => {
	const { gate, content } = gatedList();
	const t = setup({ content });
	await finishHard(t, () => {
		gate.mode = 'hold';
	});
	const done = t.game.dismiss('hard');
	await later();
	assert.equal(summaryOf(t.game.slot('hard'))?.list, 'loading');
	assert.deepEqual(summaryOf(t.game.slot('hard'))?.prompts, []);
	gate.release(null);
	await done;
	assert.equal(summaryOf(t.game.slot('hard'))?.list, 'missing');
	assert.deepEqual(summaryOf(t.game.slot('hard'))?.prompts, []);
	gate.mode = 'pass';
	const again = await t.reopen();
	assert.equal(summaryOf(again.slot('hard'))?.list, 'ready');
});

test('a list fetch that fails is missing, and the game reports why', async () => {
	const { gate, content } = gatedList();
	const t = setup({ content });
	await finishHard(t, () => {
		gate.mode = 'throw';
	});
	await t.game.dismiss('hard');
	assert.equal(summaryOf(t.game.slot('hard'))?.list, 'missing');
	assert.match(t.game.error ?? '', /offline/);
});

test('a locked answer shows its line and its mark; a live prompt and a miss show neither', async () => {
	const t = lined();
	await t.game.open();
	await t.game.start('standard', true);
	assert.deepEqual([t.prompt().about, t.prompt().mark], [null, null]);
	await t.type('standard', 'Java');
	assert.deepEqual([t.prompt().about, t.prompt().mark], [JAVA_LINE, null]);
	await t.game.dismiss('standard');
	await t.game.send('standard', { type: 'skip' });
	assert.deepEqual([t.prompt().about, t.prompt().mark], [null, null]);
});

test('a popular pick and an egg are marked when they lock', async () => {
	const t = lined();
	await t.game.open();
	await t.game.start('standard', true);
	await t.type('standard', 'C');
	assert.equal(t.prompt().mark, 'pick');
	const egg = await t.playTo8('hard');
	assert.equal(egg.mark, 'egg');
});

test('the summary gives each answer its line, link and mark, and suggests the next three levels', async () => {
	const t = lined();
	await t.game.open();
	const summary = await t.finish('standard', [2, 'skip', 1, 8, 3, 7]);
	assert.ok(summary);
	assert.equal(summary.list, 'ready');
	const first = summary.prompts[0];
	assert.ok(first);
	assert.equal(first.yours?.label, t.firstWorth('standard', 0, 2));
	assert.deepEqual(
		first.could.map((c) => c.bits),
		[3, 4, 5],
	);
	assert.deepEqual(
		summary.prompts[1]?.could.map((c) => c.bits),
		[1, 2, 3],
	);
	assert.deepEqual(summary.prompts[3]?.could, []);
	assert.deepEqual(summary.prompts[5]?.could, []);
	const all = first.groups.flatMap((g) => g.answers);
	assert.equal(all.find((a) => a.label === 'Java')?.about, JAVA_LINE);
	assert.equal(all.find((a) => a.label === 'C')?.mark, 'pick');
	assert.ok(
		summary.prompts
			.flatMap((p) => p.groups)
			.filter((g) => g.bits === 8)
			.every((g) => g.answers.every((a) => a.mark === 'egg')),
	);
});

test('a miss has no answer of its own, and a level with nobody is skipped in the suggestions', async () => {
	const t = lined();
	await t.game.open();
	const summary = await t.finish('standard', [
		'skip',
		'skip',
		'skip',
		'skip',
		3,
		'skip',
	]);
	const fifth = summary?.prompts[4];
	assert.equal(summary?.prompts[0]?.yours, null);
	assert.deepEqual(
		fifth?.could.map((c) => c.bits),
		[5, 6],
	);
});

test('a link on the list reaches the summary, and could starts from the record, not the list entry', async () => {
	const t = lined({ links: { java: 'https://example.org/java' } });
	await t.game.open();
	const summary = await t.finish('standard', [2, 1, 1, 1, 1, 1]);
	const all = summary?.prompts[0]?.groups.flatMap((g) => g.answers) ?? [];
	assert.equal(
		all.find((a) => a.label === 'Java')?.link,
		'https://example.org/java',
	);
	assert.equal(all.find((a) => a.label === 'C')?.link, null);
});

test('could uses the bits the record holds even when the list lacks the answer', async () => {
	const inner = fixtureContent(rounds, prompts);
	const t = setup({
		content: {
			play: inner.play,
			reveal: async (round, day) => {
				const list = await inner.reveal(round, day);
				if (list === null) return null;
				return {
					...list,
					answers: list.answers.map((one, i) =>
						i === 0 ? one.filter((a) => a.id !== 'c') : one,
					),
				};
			},
		},
	});
	await t.game.open();
	await t.game.start('standard', true);
	await t.game.send('standard', { type: 'typed', draft: 'C' });
	await t.game.send('standard', { type: 'submit' });
	for (let i = 0; i < 6; i++) {
		if (i > 0) await t.game.send('standard', { type: 'skip' });
		await t.game.dismiss('standard');
	}
	const first = summaryOf(t.game.slot('standard'))?.prompts[0];
	assert.equal(first?.yours, null);
	assert.deepEqual(
		first?.could.map((c) => c.bits),
		[3, 4, 5],
	);
});
