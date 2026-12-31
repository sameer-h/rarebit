import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
	firstWorth,
	fixtureContent,
	type TestPrompt,
} from '../../src/content/fixture.ts';
import type { Round } from '../../src/core/types.ts';

const prompts = JSON.parse(
	readFileSync('tests/fixtures/match/prompts.json', 'utf8'),
) as Record<string, TestPrompt>;
const rounds = JSON.parse(
	readFileSync('tests/fixtures/round.json', 'utf8'),
) as Record<Round, string[]>;

test('the test rounds come through the content port, the same every day', async () => {
	const source = fixtureContent(rounds, prompts);
	const play = await source.play('standard', 20_804);
	assert.ok(play);
	assert.deepEqual(
		play.prompts.map((p) => p.id),
		rounds.standard,
	);
	assert.deepEqual(
		[
			play.prompts[0]?.text,
			play.prompts[0]?.words,
			play.prompts[0]?.count,
			play.prompts[0]?.help,
		],
		['Name a programming language', 4, 25, null],
	);
	const verdict = await play.judge.judge(0, 'c sharp');
	assert.equal(verdict.kind === 'accept' ? verdict.answer.bits : -1, 3);
	assert.deepEqual((await source.play('standard', 1))?.prompts, play.prompts);
});

test('the reveal lists every accepted answer, rarest first, with bits from 1 to 8', async () => {
	const source = fixtureContent(rounds, prompts);
	for (const round of ['standard', 'hard'] as const) {
		const reveal = await source.reveal(round, 20_804);
		assert.ok(reveal);
		assert.equal(reveal.answers.length, 6);
		for (const list of reveal.answers) {
			assert.ok(list.length >= 15);
			for (const [i, a] of list.entries()) {
				assert.ok(
					Number.isInteger(a.bits) && a.bits >= 1 && a.bits <= 8,
					a.label,
				);
				const before = list[i - 1];
				if (before)
					assert.ok(
						before.bits > a.bits ||
							(before.bits === a.bits &&
								before.label.toLowerCase() <= a.label.toLowerCase()),
						a.label,
					);
			}
		}
	}
	const reveal = await source.reveal('standard', 20_804);
	assert.ok(reveal);
	assert.equal(firstWorth(reveal, 0, 3), 'C#');
	assert.equal(reveal.answers[0]?.length, 25);
});

test('content that is not there is null, never an error', async () => {
	const none = fixtureContent({ standard: ['languages', 'nowhere'] }, prompts);
	assert.deepEqual(
		[
			await none.play('standard', 1),
			await none.reveal('standard', 1),
			await none.play('hard', 1),
		],
		[null, null, null],
	);
	assert.equal(
		await fixtureContent({ standard: [] }, prompts).play('standard', 1),
		null,
	);
});

test('the hints, judge and answer counts of the test rounds match what the test page showed', async () => {
	const hard = await fixtureContent(rounds, prompts).play('hard', 1);
	assert.ok(hard);
	assert.deepEqual(
		hard.prompts.map((p) => p.text),
		[
			'Name a sorting algorithm',
			'Name a graph algorithm',
			'Name a cryptographic hash function',
			'Name a Unix command',
			'Name a git subcommand',
			'Name a data structure',
		],
	);
	assert.deepEqual(
		hard.prompts.map((p) => [p.id, p.words]),
		[
			['sorting', 4],
			['graph', 4],
			['hashes', 5],
			['unix', 4],
			['git', 4],
			['structures', 4],
		],
	);
	assert.deepEqual(
		hard.prompts.map((p) => p.count),
		[18, 15, 16, 33, 26, 19],
	);
	assert.deepEqual(
		hard.prompts.map((p) => p.hint),
		[null, null, null, null, null, null],
	);
	const standard = await fixtureContent(rounds, prompts).play('standard', 1);
	assert.ok(standard);
	assert.deepEqual(
		standard.prompts.map((p) => p.count),
		[25, 33, 20, 26, 19, 16],
	);
	assert.deepEqual(
		standard.prompts.slice(0, 3).map((p) => p.hint),
		[
			{ first: 'J', letters: 4 },
			{ first: 'L', letters: 2 },
			{ first: '2', letters: 5 },
		],
	);
	assert.equal((await hard.judge.judge(0, 'quick')).kind, 'accept');
	assert.equal((await hard.judge.judge(3, 'tuoch')).kind, 'confirm');
	assert.deepEqual(await hard.judge.judge(9, 'quick'), {
		kind: 'reject',
		why: 'no-match',
	});
});

test('a prompt with no 1-bit answer has no hint', async () => {
	const source = fixtureContent(
		{ standard: ['x'] },
		{
			x: {
				text: 'Name a thing',
				match: { id: 'x', answers: [{ id: 'a', label: 'Alpha', bits: 3 }] },
			},
		},
	);
	const play = await source.play('standard', 1);
	assert.deepEqual(
		play?.prompts.map((p) => p.hint),
		[null],
	);
});

test('every prompt has a first answer worth 3 bits where one exists, and the judge accepts it', async () => {
	const source = fixtureContent(rounds, prompts);
	for (const round of ['standard', 'hard'] as const) {
		const play = await source.play(round, 1);
		const reveal = await source.reveal(round, 1);
		assert.ok(play && reveal);
		for (const [i] of play.prompts.entries()) {
			const label = firstWorth(reveal, i, 3);
			assert.equal(
				(await play.judge.judge(i, label)).kind,
				'accept',
				`${round} ${i} ${label}`,
			);
		}
	}
	const one = await fixtureContent(
		{ standard: ['languages'], hard: ['sorting'] },
		prompts,
	).reveal('standard', 1);
	assert.ok(one);
	assert.equal(firstWorth(one, 0, 3), 'C#');
	const hard = await fixtureContent(
		{ standard: ['languages'], hard: ['sorting'] },
		prompts,
	).reveal('hard', 1);
	assert.ok(hard);
	assert.equal(firstWorth(hard, 0, 3), 'Heapsort');
});

test('a prompt that does not compile is null from both methods, never a rejection', async () => {
	const bad = fixtureContent(
		{ standard: ['bad'] },
		{
			bad: {
				text: 'Name something',
				match: {
					id: 'bad',
					answers: [{ id: 'a', label: 'Alpha', bits: 99 }],
				},
			},
		},
	);
	assert.deepEqual(
		[await bad.play('standard', 1), await bad.reveal('standard', 1)],
		[null, null],
	);
});
