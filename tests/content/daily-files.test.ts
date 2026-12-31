import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { isPlayFile, isRevealFile } from '../../src/content/file.ts';
import { fixtureContent, type TestPrompt } from '../../src/content/fixture.ts';
import { scramble, seedOf } from '../../src/content/scramble.ts';
import { dayKey, parseDayKey } from '../../src/core/day.ts';
import { ROUNDS } from '../../src/core/types.ts';
import { runScript, SCRIPTS } from '../../src/game/script.ts';
import {
	buildDay,
	dayOf,
	decode,
	encode,
	filesOf,
} from '../../tools/content/daily.ts';
import { packPrompt } from '../../tools/content/pack.ts';
import { lineProblems } from '../../tools/content/rules.ts';
import { testPacked } from '../../tools/content/testday.ts';
import { gameHands, prompts, rounds, setup } from '../game/helpers.ts';
import { type Doc, readyTree } from './sample.ts';

test('the seed comes from the day, the round and the kind', () => {
	assert.equal(seedOf('2026-12-18', 'standard', 'play'), 754157169);
	assert.equal(seedOf('2026-12-18', 'hard', 'reveal'), 3237678622);
});

test('the scramble is a fixed stream, and twice is nothing', () => {
	assert.deepEqual(
		[...scramble(new Uint8Array(8), 754157169)],
		[143, 49, 88, 118, 26, 161, 117, 213],
	);
	assert.deepEqual(
		[...scramble(new Uint8Array(8), 3237678622)],
		[194, 91, 112, 155, 63, 70, 230, 178],
	);
	const bytes = Uint8Array.from([1, 2, 3, 250, 0]);
	assert.deepEqual(scramble(scramble(bytes, 99), 99), bytes);
	assert.deepEqual([...bytes], [1, 2, 3, 250, 0]);
	assert.notDeepEqual(scramble(bytes, 0), bytes);
});

test('a file comes back from its bytes, and does not look like gzip', () => {
	const { play, reveal } = filesOf(
		'2026-12-18',
		'standard',
		testPacked('standard'),
	);
	const bytes = encode(play, 'play');
	assert.notDeepEqual([...bytes.slice(0, 2)], [0x1f, 0x8b]);
	assert.deepEqual(decode(bytes, '2026-12-18', 'standard', 'play'), play);
	assert.deepEqual(
		decode(encode(reveal, 'reveal'), '2026-12-18', 'standard', 'reveal'),
		reveal,
	);
	assert.throws(() => decode(bytes, '2026-12-19', 'standard', 'play'));
	assert.throws(() =>
		decode(bytes.slice(0, 40), '2026-12-18', 'standard', 'play'),
	);
});

test('a file is checked against the day and round asked for', () => {
	const { play, reveal } = filesOf('2026-12-18', 'hard', testPacked('hard'));
	const copy = { ...play };
	assert.ok(isPlayFile(play, '2026-12-18', 'hard'));
	assert.ok(isRevealFile(reveal, '2026-12-18', 'hard'));
	assert.ok(!isPlayFile(play, '2026-12-19', 'hard'));
	assert.ok(!isPlayFile(play, '2026-12-18', 'standard'));
	assert.ok(!isPlayFile({ ...copy, v: 2 }, '2026-12-18', 'hard'));
	assert.ok(!isPlayFile({ ...copy, prompts: [] }, '2026-12-18', 'hard'));
	assert.ok(!isPlayFile(reveal, '2026-12-18', 'hard'));
	assert.ok(!isRevealFile(play, '2026-12-18', 'hard'));
	for (const junk of [null, 7, 'x', [], {}])
		assert.ok(
			!isPlayFile(junk, '2026-12-18', 'hard') &&
				!isRevealFile(junk, '2026-12-18', 'hard'),
		);
});

const batch = (from: string, ids: string) => ({
	from,
	days: [...ids].map((id) => ({ id, standard: [], hard: [] })),
});

const played = (batches: ReturnType<typeof batch>[], from: string, n: number) =>
	Array.from(
		{ length: n },
		(_, i) => dayOf({ batches }, dayKey((parseDayKey(from) ?? 0) + i)).id,
	).join('');

test('days rotate from the start date, in both directions', () => {
	const only = [batch('2026-12-01', 'ab')];
	assert.equal(played(only, '2026-11-30', 4), 'baba');
	assert.equal(played(only, '2027-03-01', 1), 'a');
});

test('a new batch of days begins on its own date and changes no date before it', () => {
	const first = batch('2026-12-01', 'abc');
	const second = batch('2026-12-08', 'de');
	const third = batch('2026-12-13', 'f');
	const before = played([first], '2026-11-29', 9);
	assert.equal(before, 'bcabcabca');
	assert.equal(played([first, second], '2026-11-29', 9), before);
	assert.equal(played([first, second], '2026-12-08', 12), 'deabcdeabcde');
	assert.equal(
		played([first, second, third], '2026-12-08', 5),
		played([first, second], '2026-12-08', 5),
	);
	assert.equal(played([first, second, third], '2026-12-13', 8), 'fdeabcfd');
});

test('the test day holds the test rounds as the game has played them', async () => {
	const before = fixtureContent(rounds, prompts);
	for (const round of ROUNDS) {
		const packed = testPacked(round);
		const play = await before.play(round, 0);
		const reveal = await before.reveal(round, 0);
		assert.ok(play && reveal);
		assert.deepEqual(
			packed.map((p) => ({ ...p.card, help: null })),
			play.prompts,
		);
		assert.deepEqual(
			packed.map((p) => p.listed.map((a) => [a.id, a.label, a.bits])),
			reveal.answers.map((list) => list.map((a) => [a.id, a.label, a.bits])),
		);
	}
});

test('the lines for the test rounds are complete, true to the rules, and include the longest allowed', () => {
	const lines = JSON.parse(
		readFileSync('tests/fixtures/content/lines.json', 'utf8'),
	);
	const standard = testPacked('standard');
	assert.ok(
		standard.every(
			(p) =>
				p.card.help !== null &&
				p.card.help.length >= 40 &&
				p.card.help.length <= 84,
		),
	);
	assert.ok(standard.some((p) => p.card.help?.length === 84));
	assert.ok(standard.every((p) => p.card.help?.endsWith('.')));
	let longest = 0;
	for (const round of ROUNDS)
		for (const packed of testPacked(round)) {
			for (let bits = 1; bits <= 8; bits++) {
				const first = packed.listed.find((a) => a.bits === bits);
				if (first)
					assert.ok(first.about !== null, `${packed.card.id}: ${first.label}`);
			}
			assert.ok(
				packed.listed.some((a) => a.link !== null),
				packed.card.id,
			);
			for (const a of packed.listed)
				if (a.about !== null) {
					assert.deepEqual(lineProblems(a.about, [a.label]), [], a.label);
					longest = Math.max(longest, a.about.length);
				}
		}
	assert.equal(longest, 140);
	assert.equal(
		Object.values(lines).flatMap((p) => (p as { picks?: string[] }).picks ?? [])
			.length,
		1,
	);
});

test('every answer a script locks has a line', async () => {
	for (const [name, script] of Object.entries(SCRIPTS)) {
		const t = setup();
		await t.game.open();
		await runScript(script, gameHands(t.game, script.round), async () => {});
		const ids = t.game.slot(script.round).record?.ids ?? [];
		const packed = testPacked(script.round);
		assert.equal(ids.length, 6, name);
		ids.forEach((id, i) => {
			if (id !== null)
				assert.ok(
					Object.hasOwn(packed[i]?.about ?? {}, id),
					`${name}: prompt ${i + 1}, ${id}`,
				);
		});
	}
});

test('a real day is built from six ready prompts and says everything that is wrong', () => {
	const tree = readyTree();
	const prompt = tree.prompts[0];
	assert.ok(prompt);
	const hard = Array(6).fill(prompt.id);
	tree.days = {
		batches: [
			{ from: '2026-12-01', days: [{ id: 'one', standard: [], hard }] },
		],
	};
	const built = buildDay(tree, '2026-12-18', 'hard');
	assert.ok(
		isPlayFile(
			decode(built.play, '2026-12-18', 'hard', 'play'),
			'2026-12-18',
			'hard',
		),
	);
	hard.splice(0, 2, 'nobody', 'nothing');
	assert.throws(
		() => buildDay(tree, '2026-12-18', 'hard'),
		/nobody[\s\S]*nothing/,
	);
});

test('the test rounds answer for a line and a pick', async () => {
	const content = fixtureContent(rounds, {
		...prompts,
		languages: {
			...prompts.languages,
			about: { java: 'A line' },
			picks: ['c'],
		} as TestPrompt,
	});
	const play = await content.play('standard', 0);
	assert.equal(play?.about(0, 'java'), 'A line');
	assert.equal(play?.about(0, 'c'), null);
	assert.equal(play?.pick(0, 'c'), true);
	assert.equal(play?.pick(9, 'c'), false);
	assert.equal(play?.about(0, 'constructor'), null);
	assert.equal(play?.pick(0, 'constructor'), false);
});

const play = () =>
	filesOf('2026-12-18', 'standard', testPacked('standard')).play;
const reveal = () =>
	filesOf('2026-12-18', 'standard', testPacked('standard')).reveal;
const clone = (value: unknown): Doc => JSON.parse(JSON.stringify(value));

const hostilePlay: [string, (doc: Doc) => void][] = [
	['five prompts', (d) => d.prompts.pop()],
	['seven prompts', (d) => d.prompts.push(clone(d.prompts[0]))],
	[
		'a match id that is not the card id',
		(d) => (d.prompts[0].match.id = 'other'),
	],
	['a count off by one', (d) => (d.prompts[0].card.count += 1)],
	['an answer that is null', (d) => (d.prompts[0].match.answers[0] = null)],
	['an answer with bits 0', (d) => (d.prompts[0].match.answers[0].bits = 0)],
	['an answer with bits 9', (d) => (d.prompts[0].match.answers[0].bits = 9)],
	[
		'an answer with bits 2.5',
		(d) => (d.prompts[0].match.answers[0].bits = 2.5),
	],
	[
		'two answers with one id',
		(d) =>
			(d.prompts[0].match.answers[1].id = d.prompts[0].match.answers[0].id),
	],
	['exact false', (d) => (d.prompts[0].match.answers[0].exact = false)],
	[
		'a keys entry that is a string',
		(d) => (d.prompts[0].match.keys[0] = 'java'),
	],
	[
		'a keys index at the end',
		(d) => (d.prompts[0].match.keys[0][1] = d.prompts[0].match.answers.length),
	],
	['a negative keys index', (d) => (d.prompts[0].match.keys[0][1] = -1)],
	[
		'a generated index past the end',
		(d) => (d.prompts[2].match.generated[0][1] = 999),
	],
	[
		'an invalidKeys index past invalid',
		(d) =>
			(d.prompts[0].match.invalidKeys[0][1] =
				d.prompts[0].match.invalid.length),
	],
	[
		'a forms entry whose second part is a string',
		(d) => (d.prompts[0].match.forms[0][1] = 'java'),
	],
	['a forms index past the end', (d) => (d.prompts[0].match.forms[0][0] = 999)],
	[
		'an invalid entry with no reason',
		(d) => delete d.prompts[0].match.invalid[0].reason,
	],
	['a number in affixes', (d) => d.prompts[0].match.affixes.push(7)],
	['a number in blocked', (d) => d.prompts[0].match.blocked.push(7)],
	['about holding a number', (d) => (d.prompts[0].about.java = 7)],
];

test('a play file with one wrong part is refused, and the check never throws', () => {
	const good = play();
	const match = good.prompts[0]?.match;
	assert.ok(match);
	for (const list of [
		match.keys,
		match.forms,
		match.invalid,
		match.invalidKeys,
	])
		assert.ok(list.length > 0);
	assert.ok((good.prompts[2]?.match.generated.length ?? 0) > 0);
	assert.ok(isPlayFile(clone(good), '2026-12-18', 'standard'));
	for (const [name, change] of hostilePlay) {
		const doc = clone(good);
		change(doc);
		assert.equal(isPlayFile(doc, '2026-12-18', 'standard'), false, name);
	}
});

const hostileReveal: [string, (doc: Doc) => void][] = [
	['five prompts', (d) => d.prompts.pop()],
	['six known entries', (d) => d.prompts[0].known.pop()],
	['bits 9', (d) => (d.prompts[0].answers[0].bits = 9)],
	['pick as a string', (d) => (d.prompts[0].answers[0].pick = 'yes')],
	[
		'a javascript link',
		(d) => (d.prompts[0].answers[0].link = 'javascript:alert(1)'),
	],
	[
		'a plain http link',
		(d) => (d.prompts[0].answers[0].link = 'http://example.org/'),
	],
	[
		'a scheme-less link',
		(d) => (d.prompts[0].answers[0].link = '//example.org/'),
	],
	['an empty link', (d) => (d.prompts[0].answers[0].link = '')],
];

test('a reveal file may carry an https link, or none', () => {
	for (const link of ['https://example.org/a', null]) {
		const doc = clone(reveal());
		doc.prompts[0].answers[0].link = link;
		assert.ok(isRevealFile(doc, '2026-12-18', 'standard'));
	}
});

test('a reveal file with one wrong part is refused, and the check never throws', () => {
	const good = reveal();
	assert.ok(isRevealFile(clone(good), '2026-12-18', 'standard'));
	for (const [name, change] of hostileReveal) {
		const doc = clone(good);
		change(doc);
		assert.equal(isRevealFile(doc, '2026-12-18', 'standard'), false, name);
	}
});

test('a real day names each problem on a line of its own, starting with the prompt', () => {
	const tree = readyTree();
	const prompt = tree.prompts[0];
	const set = tree.sets[0];
	assert.ok(prompt && set);
	const draft = { ...prompt, id: 'draft-one', status: 'draft' as const };
	tree.prompts.push(draft);
	const [first, second] = set.entities;
	assert.ok(first && second);
	second.aliases = [first.label];
	const hard = ['nobody', 'draft-one', prompt.id];
	tree.days = {
		batches: [
			{ from: '2026-12-01', days: [{ id: 'one', standard: [], hard }] },
		],
	};
	assert.throws(
		() => buildDay(tree, '2026-12-18', 'hard'),
		(error: Error) => {
			const lines = error.message.split('\n');
			assert.ok(lines.length >= 3, error.message);
			assert.ok(lines[0]?.startsWith('nobody:'), error.message);
			assert.ok(lines[1]?.startsWith('draft-one:'), error.message);
			assert.ok(
				lines.slice(2).every((l) => l.startsWith(`${prompt.id}:`)),
				error.message,
			);
			return true;
		},
	);
});

test('the lines and picks in the reveal file are the ones in the play file', () => {
	for (const round of ROUNDS) {
		const { play, reveal } = filesOf('2026-12-18', round, testPacked(round));
		play.prompts.forEach((p, i) => {
			const listed = reveal.prompts[i]?.answers ?? [];
			for (const a of listed) {
				const line = Object.hasOwn(p.about, a.id) ? p.about[a.id] : null;
				assert.equal(a.about, line ?? null, a.id);
				assert.equal(a.pick, p.picks.includes(a.id), a.id);
			}
			assert.equal(
				listed.filter((a) => a.about !== null).length,
				Object.keys(p.about).length,
			);
		});
	}
});

test('a day holding a prompt of 1,500 answers packs into two daily files under 200 KB that read back whole', () => {
	const tree = readyTree({ answers: 1500 });
	const prompt = tree.prompts[0];
	assert.ok(prompt);
	const small = readyTree();
	const other = small.prompts[0];
	assert.ok(other);
	const rest = packPrompt(small, other);
	const { play, reveal } = filesOf('2026-12-18', 'hard', [
		packPrompt(tree, prompt),
		rest,
		rest,
		rest,
		rest,
		rest,
	]);
	const playBytes = encode(play, 'play');
	const revealBytes = encode(reveal, 'reveal');
	const playBack = decode(playBytes, '2026-12-18', 'hard', 'play');
	const revealBack = decode(revealBytes, '2026-12-18', 'hard', 'reveal');
	assert.ok(isPlayFile(playBack, '2026-12-18', 'hard'));
	assert.ok(isRevealFile(revealBack, '2026-12-18', 'hard'));
	assert.equal(playBack.prompts[0]?.card.count, 1500);
	assert.equal(playBack.prompts[0]?.match.answers.length, 1500);
	const answers = revealBack.prompts[0]?.answers ?? [];
	assert.equal(answers.length, 1500);
	const fold = (a: string, b: string) => {
		const x = a.toLowerCase();
		const y = b.toLowerCase();
		if (x !== y) return x < y ? -1 : 1;
		return a < b ? -1 : a > b ? 1 : 0;
	};
	for (let bits = 1; bits <= 8; bits++) {
		const labels = answers.filter((a) => a.bits === bits).map((a) => a.label);
		assert.deepEqual(labels, [...labels].sort(fold), `level ${bits}`);
	}
	assert.ok(playBytes.length < 200_000, `play file ${playBytes.length} bytes`);
	assert.ok(
		revealBytes.length < 200_000,
		`list file ${revealBytes.length} bytes`,
	);
});
