import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
	CARD_CUTS,
	countLine,
	cutForms,
	cutGroups,
	cutNotes,
	cutScope,
	flagsLine,
	isCut,
	levelLine,
	noteSections,
	simLine,
} from '../../src/content/cardlines.ts';
import { isReply } from '../../src/dev/cards/reply.ts';
import {
	cardsOf,
	cardsReply,
	cardText,
	uniquePairs,
	wordingNotes,
} from '../../tools/content/cards.ts';
import { cardArgs, card as cardCommand } from '../../tools/content/commands.ts';
import { checkLoaded } from '../../tools/content/rules.ts';
import { loadTree, shapeTree } from '../../tools/content/shape.ts';
import { trapNotes } from '../../tools/content/traps.ts';
import { readFiles } from '../../tools/content/tree.ts';
import type { Tree } from '../../tools/content/types.ts';
import { createCardsAnswerer } from '../../tools/content/vite.ts';
import { inFolder } from './disk.ts';
import {
	type Doc,
	edit,
	readyFiles,
	readyTree,
	relevel,
	SHOWN_LABEL,
	SHOWN_LINE,
	sampleFiles,
	sharedFiles,
} from './sample.ts';

test('a card gathers what a reviewer reads', () => {
	const tree = readyTree();
	const [card] = cardsOf(tree, []);
	assert.ok(card);
	assert.deepEqual(
		[card.id, card.round, card.count, card.status],
		['h-sorting-algorithm', 'hard', 40, 'ready'],
	);
	assert.equal(card.top.length, 10);
	assert.equal(card.top[0]?.label, 'Quicksort');
	assert.equal(card.levels.length, 7);
	assert.ok(
		Math.abs(card.levels.reduce((sum, l) => sum + l.share, 0) - 1) < 1e-6,
	);
	assert.equal(card.eggs.length, 1);
	assert.deepEqual(
		card.invalid.map((w) => w.duringPlay),
		[true, true, true, true, false],
	);
	assert.equal(card.tail.length, 5);
	assert.ok(card.tail.every((a) => a.level >= 5 && a.level <= 7));
	assert.deepEqual(cardsOf(tree, [])[0]?.tail, card.tail);
	assert.deepEqual(card.sim, {
		inputs: 300,
		rejected: 0,
		unreviewed: 0,
		noise: 0,
	});
	assert.deepEqual(card.checked, { done: 40, of: 40 });
});

test("the card's most given are by final level, then placed by the formula before by hand, then rank", () => {
	const files = relevel(
		edit(readyFiles(), 'prompts/hard/h-sorting-algorithm.json', (p) => {
			p.overrides = [{ id: 'sort-e', level: 3, reason: 'moved by hand' }];
			p.picks = ['sort-c'];
		}),
	);
	const tree = shapeTree(readFiles(files).raw).tree;
	const labels = new Map(
		(tree.sets[0]?.entities ?? []).map((e) => [e.id, e.label]),
	);
	const [card] = cardsOf(tree, []);
	assert.ok(card);
	const ids = [
		'quicksort',
		'sort-b',
		'sort-d',
		'sort-f',
		'sort-g',
		'sort-h',
		'sort-i',
		'sort-j',
		'sort-k',
		'sort-l',
	];
	assert.deepEqual(
		card.top.map((a) => a.label),
		ids.map((id) => labels.get(id)),
	);
	assert.deepEqual(
		card.top.map((a) => a.level),
		[1, 1, 1, 2, 2, 2, 2, 2, 2, 2],
	);
});

test('answers with no link are counted, and the count line says so', () => {
	const tree = readyTree();
	assert.equal(first(tree).noLink, 0);
	assert.deepEqual(
		cardText(first(tree))
			.filter((l) => /answers/.test(l))
			.slice(0, 1),
		['40 answers'],
	);
	const [a, b] = tree.sets[0]?.entities.slice(3) ?? [];
	assert.ok(a && b);
	a.link = null;
	b.link = null;
	const card = first(tree);
	assert.equal(card.noLink, 2);
	assert.ok(cardText(card).includes('40 answers, 2 with no link'));
	assert.equal(countLine(40, 0), '40 answers');
	assert.equal(countLine(40, 2), '40 answers, 2 with no link');
});

test('the card says which flags the prompt holds, and says nothing without any', () => {
	const tree = readyTree();
	assert.deepEqual(first(tree).flags, []);
	assert.ok(!cardText(first(tree)).some((l) => l.startsWith('Flags:')));
	const prompt = tree.prompts[0];
	assert.ok(prompt);
	prompt.flags = ['country', 'plain-names'];
	const card = first(tree);
	assert.deepEqual(card.flags, ['country', 'plain-names']);
	const lines = cardText(card);
	assert.equal(
		lines[lines.indexOf(`Scope: ${card.scope}`) + 1],
		'Flags: country, plain-names',
	);
	assert.equal(flagsLine([]), null);
});

test('a draft with no levels still has a card, and problems land on their prompt', () => {
	const tree = shapeTree(readFiles(sampleFiles()).raw).tree;
	const [card] = cardsOf(tree, [
		{
			file: 'prompts/hard/h-sorting-algorithm.json',
			at: 'eggs',
			message: 'x',
		},
		{ file: 'sets/sorts.json', at: '', message: 'y' },
		{ file: 'sets/other.json', at: '', message: 'z' },
	]);
	assert.deepEqual([card?.top, card?.levels, card?.tail], [[], [], []]);
	assert.deepEqual(card?.problems, [
		'prompts/hard/h-sorting-algorithm.json: eggs: x',
		'sets/sorts.json: y',
	]);
});

function first(tree: Tree) {
	const [card] = cardsOf(tree, []);
	assert.ok(card);
	return card;
}

test('a prompt that does not pack still has a card, with its sim unknown', () => {
	const tree = readyTree();
	const entity = tree.sets[0]?.entities[1];
	assert.ok(entity);
	entity.label = '';
	const card = first(tree);
	assert.deepEqual(card.near, []);
	assert.deepEqual(card.sim, {
		inputs: 300,
		rejected: null,
		unreviewed: null,
		noise: null,
	});
	assert.equal(card.problems.length, 1);
	assert.match(card.problems[0] ?? '', /packing failed/);
});

test('levels made for another revision give empty levels, top and tail', () => {
	const tree = readyTree();
	const prompt = tree.prompts[0];
	assert.ok(prompt);
	prompt.revision += 1;
	const card = first(tree);
	assert.deepEqual([card.levels, card.top, card.tail], [[], [], []]);
	assert.equal(card.count, 40);
});

test('an egg is counted on its auto level, so every answer is in a row', () => {
	const tree = readyTree();
	const card = first(tree);
	const egg = tree.rarity[0]?.answers.find((r) => r.level === 8);
	assert.ok(egg);
	assert.equal(
		card.levels.reduce((sum, l) => sum + l.answers, 0),
		40,
	);
	assert.deepEqual(
		card.levels.map((l) => l.level),
		[1, 2, 3, 4, 5, 6, 7],
	);
	assert.ok((card.levels[egg.auto - 1]?.answers ?? 0) >= 1);
});

test('a sim with rejected inputs that have no reason is counted', () => {
	const tree = readyTree();
	const sim = tree.sims[0];
	assert.ok(sim);
	sim.inputs = [...sim.inputs, 'qqqzzz', 'qqqzzz', 'xxyyww'];
	sim.reviewed = { qqqzzz: 'noise: gibberish' };
	assert.deepEqual(first(tree).sim, {
		inputs: 303,
		rejected: 3,
		unreviewed: 1,
		noise: 2,
	});
});

test('marks short of the members are counted', () => {
	const tree = readyTree();
	const marks = tree.checks[0]?.checked;
	assert.ok(marks);
	const [gone] = Object.keys(marks).slice(-1);
	assert.ok(gone);
	delete marks[gone];
	assert.deepEqual(first(tree).checked, { done: 39, of: 40 });
});

test('problems that belong to no card are returned apart', () => {
	const reply = cardsReply(readyTree(), [
		{ file: 'sources.json', at: 'x', message: 'a' },
		{ file: 'days.json', at: '', message: 'b' },
		{ file: 'sets/sorts.json', at: '', message: 'c' },
	]);
	assert.deepEqual(reply.other, ['sources.json: x: a', 'days.json: b']);
	assert.deepEqual(reply.cards[0]?.problems, ['sets/sorts.json: c']);
});

function wire(value: unknown): unknown {
	return JSON.parse(JSON.stringify(value));
}

test('the page accepts the reply the endpoint gives', () => {
	assert.ok(isReply(wire(cardsReply(readyTree(), []))));
	assert.ok(
		isReply(wire(cardsReply(shapeTree(readFiles(sampleFiles()).raw).tree, []))),
	);
	assert.ok(isReply({ cards: [], other: [] }));
	const broken = readyTree();
	const entity = broken.sets[0]?.entities[1];
	assert.ok(entity);
	entity.label = '';
	assert.ok(isReply(wire(cardsReply(broken, []))));
});

test('the page refuses a reply that would crash it', () => {
	type Loose = { cards: Record<string, unknown>[]; other: unknown };
	const change = (edit: (reply: Loose) => void): unknown => {
		const reply = wire(cardsReply(readyTree(), [])) as Loose;
		edit(reply);
		return reply;
	};
	const card = (reply: Loose) => reply.cards[0] as Doc;
	const cases: [string, unknown][] = [
		['no sim key', change((r) => delete card(r).sim)],
		['no flags key', change((r) => delete card(r).flags)],
		[
			'flags holding a number',
			change((r) => {
				card(r).flags = [1];
			}),
		],
		['no noLink key', change((r) => delete card(r).noLink)],
		[
			'noLink fractional',
			change((r) => {
				card(r).noLink = 0.5;
			}),
		],
		[
			'sim.rejected a string',
			change((r) => {
				card(r).sim.rejected = 'x';
			}),
		],
		[
			'sim.inputs null',
			change((r) => {
				card(r).sim.inputs = null;
			}),
		],
		[
			'sim.unreviewed fractional',
			change((r) => {
				card(r).sim.unreviewed = 1.5;
			}),
		],
		['sim.noise missing', change((r) => delete card(r).sim.noise)],
		[
			'sim.noise fractional',
			change((r) => {
				card(r).sim.noise = 0.5;
			}),
		],
		[
			'near entry a string',
			change((r) => {
				card(r).near = ['ab'];
			}),
		],
		['checked.done missing', change((r) => delete card(r).checked.done)],
		[
			'top entry without level',
			change((r) => {
				card(r).top = [{ label: 'a' }];
			}),
		],
		[
			'levels entry without share',
			change((r) => {
				card(r).levels = [{ level: 1, answers: 1, target: 1 }];
			}),
		],
		[
			'eggs entry a number',
			change((r) => {
				card(r).eggs = [3];
			}),
		],
		[
			'invalid forms not strings',
			change((r) => {
				card(r).invalid = [{ forms: [1], reason: 'x', duringPlay: true }];
			}),
		],
		[
			'invalid without duringPlay',
			change((r) => {
				card(r).invalid = [{ forms: ['a'], reason: 'x' }];
			}),
		],
		[
			'invalid duringPlay a string',
			change((r) => {
				card(r).invalid = [{ forms: ['a'], reason: 'x', duringPlay: 'no' }];
			}),
		],
		[
			'tail about a number',
			change((r) => {
				card(r).tail = [{ label: 'a', level: 5, about: 3 }];
			}),
		],
		[
			'picks holding a number',
			change((r) => {
				card(r).picks = [1];
			}),
		],
		[
			'problems holding a number',
			change((r) => {
				card(r).problems = [1];
			}),
		],
		[
			'round easy',
			change((r) => {
				card(r).round = 'easy';
			}),
		],
		[
			'help a number',
			change((r) => {
				card(r).help = 3;
			}),
		],
		['cards not a list', { cards: {}, other: [] }],
		['other holding a number', { cards: [], other: [3] }],
		['null', null],
		['a string', 'x'],
	];
	for (const [name, value] of cases) assert.equal(isReply(value), false, name);
});

test('the page tells the picture script when it has finished', () => {
	const page = readFileSync('src/dev/cards/Cards.tsx', 'utf8');
	assert.match(page, /dataset\.overflow\s*=\s*String\(sideways\(\)\)/);
	assert.match(page, /dataset\.ready\s*=\s*'1'/);
	assert.match(page, /title="One typo apart"/);
	assert.match(page, /id=\{card\.id\}/);
	assert.match(page, /flagsLine\(card\.flags\)/);
	assert.match(page, /countLine\(card\.count, card\.noLink\)/);
	assert.doesNotMatch(page, /Near pairs/);
});

function fakeLoad() {
	const calls = { load: 0, stamp: 0 };
	const state = { stamp: 'a' };
	const tree = readyTree();
	const answer = createCardsAnswerer({
		load: () => {
			calls.load++;
			return {
				tree,
				problems: [{ file: 'sets/sorts.json', at: '', message: 'broken' }],
			};
		},
		stamp: () => {
			calls.stamp++;
			return state.stamp;
		},
	});
	return { answer, calls, state };
}

test('the cards endpoint answers GET and HEAD from this machine, even for a tree with problems', () => {
	const { answer } = fakeLoad();
	for (const address of ['127.0.0.1', '::1', '::ffff:127.0.0.1']) {
		for (const method of ['GET', 'HEAD']) {
			const got = answer('/_cards.json?x=1', 'content', method, address);
			assert.equal(got?.status, 200, `${method} ${address}`);
			if (got?.status === 200)
				assert.deepEqual(got.body.cards[0]?.problems, [
					'sets/sorts.json: broken',
				]);
		}
	}
	assert.equal(answer('/_cards.json', 'content', 'POST', '127.0.0.1'), null);
	assert.equal(answer('/other', 'content', 'GET', '127.0.0.1'), null);
});

test('the cards endpoint reads the tree again only when the stamp changes', () => {
	const { answer, calls, state } = fakeLoad();
	answer('/_cards.json', 'content', 'GET', '::1');
	answer('/_cards.json', 'content', 'GET', '::1');
	assert.equal(calls.load, 1);
	state.stamp = 'b';
	answer('/_cards.json', 'content', 'GET', '::1');
	assert.equal(calls.load, 2);
});

test('the cards endpoint refuses any other address and does no tree work', () => {
	const { answer, calls } = fakeLoad();
	for (const address of ['192.168.1.20', undefined]) {
		assert.deepEqual(answer('/_cards.json', 'content', 'GET', address), {
			status: 403,
			body: 'The prompt cards are served to this machine only.',
		});
	}
	assert.deepEqual([calls.load, calls.stamp], [0, 0]);
});

test('the sim line says how much of the rejected crowd is noise', () => {
	const sim = { inputs: 300, rejected: 21, unreviewed: 0, noise: 17 };
	assert.equal(
		simLine(sim),
		'Sim: 300 inputs, 21 rejected (17 noise), all reviewed',
	);
	assert.equal(
		simLine({ ...sim, unreviewed: 3 }),
		'Sim: 300 inputs, 21 rejected (17 noise), 3 NOT REVIEWED',
	);
	assert.equal(simLine(null), 'Sim: no file');
	assert.equal(
		simLine({ inputs: 300, rejected: null, unreviewed: null, noise: null }),
		'Sim: 300 inputs, not judged (the prompt does not compile)',
	);
});

test('two answers near each other by two pairs of keys are listed once', () => {
	const tree = readyTree();
	const entities = tree.sets[0]?.entities;
	assert.ok(entities?.[1] && entities[2]);
	entities[1].label = 'Bogosort';
	entities[1].aliases = ['Bogo'];
	entities[2].label = 'Bozosort';
	entities[2].aliases = ['Bozo'];
	const found = first(tree).near.filter(
		([a, b]) => a === 'Bogosort' && b === 'Bozosort',
	);
	assert.deepEqual(found, [['Bogosort', 'Bozosort']]);
});

test('a pair found both ways round is one pair, and different pairs stay, in order of first appearance', () => {
	assert.deepEqual(
		uniquePairs([
			['b', 'a'],
			['c', 'd'],
			['a', 'b'],
			['b', 'a'],
			['a', 'c'],
		]),
		[
			['b', 'a'],
			['c', 'd'],
			['a', 'c'],
		],
	);
	assert.deepEqual(uniquePairs([]), []);
	assert.deepEqual(
		uniquePairs([
			['x', 'y'],
			['x', 'z'],
		]),
		[
			['x', 'y'],
			['x', 'z'],
		],
	);
});

const percentOf = (x: number) => `${Math.round(100 * x)}%`;

test('the card as text has one line or block per part, in the order of the page', () => {
	const card = first(readyTree());
	const lines = cardText({
		...card,
		picks: ['Quicksort', 'Sort B'],
		near: [['Sort B', 'Sort C']],
	});
	const head = [
		'Name a sorting algorithm',
		'h-sorting-algorithm · ready · hard · algorithms',
		'Scope: Any published algorithm whose purpose is to put a list in order. Joke sorts count.',
		'40 answers',
		'Levels:',
	];
	assert.deepEqual(lines.slice(0, 5), head);
	const levels = card.levels.map(
		(l) =>
			`  level ${l.level}: ${l.answers} answers, ${percentOf(l.share)} of players (target ${percentOf(l.target)})`,
	);
	assert.deepEqual(lines.slice(5, 12), levels);
	assert.equal(lines[5], '  level 1: 4 answers, 52% of players (target 50%)');
	const top = card.top.map(
		(a, i) => `  ${i + 1}. ${a.label} (level ${a.level})`,
	);
	assert.deepEqual(lines.slice(12, 23), ['Most given:', ...top]);
	assert.equal(lines[13], '  1. Quicksort (level 1)');
	const rest = lines.slice(23);
	assert.equal(rest[0], 'Popular picks: Quicksort, Sort B');
	assert.deepEqual(rest.slice(1, 3), [
		'Easter eggs:',
		'  Sort AN: A made-up sort used only by the tests, number 39 in its list',
	]);
	assert.equal(rest[3], 'Known wrong answers:');
	assert.equal(
		rest[4],
		'  Wrong 1: Not a sorting algorithm, only a test answer number 1',
	);
	const at = rest.indexOf('From the rare end:');
	assert.equal(at, 9);
	const tail = card.tail.map(
		(a) =>
			`  ${a.label} (level ${a.level})${a.about === null ? '' : `: ${a.about}`}`,
	);
	assert.deepEqual(rest.slice(at + 1, at + 6), tail);
	assert.deepEqual(rest.slice(at + 6, at + 9), [
		'One typo apart: Sort B / Sort C',
		'Sim: 300 inputs, 0 rejected (0 noise), all reviewed',
		'Checked: 40 of 40',
	]);
	assert.deepEqual(rest.slice(at + 9), [
		'Wording to look at:',
		...card.wording.map((l) => `  ${l}`),
	]);
});

test('the card as text says what is missing, part by part', () => {
	const card = first(readyTree());
	const bare = cardText({
		...card,
		levels: [],
		top: [],
		picks: [],
		eggs: [],
		invalid: [],
		tail: [],
		near: [],
		sim: null,
		checked: { done: 38, of: 40 },
		wording: [],
	});
	assert.deepEqual(bare.slice(3), [
		'40 answers',
		'No current levels.',
		'Popular picks: none',
		'Easter eggs: none',
		'Known wrong answers: none',
		'One typo apart: none',
		'Sim: no file',
		'Checked: 38 of 40',
	]);
	assert.ok(!bare.includes('Most given:'));
	assert.ok(!bare.includes('From the rare end:'));
});

test('the card as text shows Help only when the prompt has one', async () => {
	const hard = cardText(first(readyTree()));
	assert.ok(!hard.some((l) => l.startsWith('Help:')));
	const standard = first(readyTree({ round: 'standard' }));
	const lines = cardText(standard);
	assert.equal(lines[1], 's-sorting-algorithm · ready · standard · how');
	assert.equal(lines[3], 'Help: Think of the ways a list ends up in order.');
});

test('the card as text lists several forms and an egg with no line', () => {
	const card = first(readyTree());
	const lines = cardText({
		...card,
		eggs: [{ label: 'Sort Z', about: null }],
		invalid: [
			{ forms: ['A', 'B'], reason: 'no', duringPlay: true },
			{ forms: ['C'], reason: 'hidden', duringPlay: false },
		],
		tail: [{ label: 'Sort Y', level: 6, about: null }],
		near: [
			['A', 'B'],
			['C', 'D'],
		],
	});
	assert.ok(lines.includes('  Sort Z'));
	assert.ok(lines.includes('  A, B: no'));
	assert.ok(lines.includes('  C: hidden (not shown to players)'));
	assert.deepEqual(
		cardText(card).filter((l) => l.endsWith(' (not shown to players)')),
		[
			'  Wrong 5: Not a sorting algorithm, only a test answer number 5 (not shown to players)',
		],
	);
	assert.ok(lines.includes('  Sort Y (level 6)'));
	assert.ok(lines.includes('One typo apart: A / B; C / D'));
});

test('a card with problems ends with them', () => {
	const card = first(readyTree());
	const lines = cardText({ ...card, problems: ['one', 'two'] });
	assert.deepEqual(lines.slice(-3), ['Problems:', '  one', '  two']);
	assert.ok(!cardText(card).includes('Problems:'));
});

test('the card command prints the card of a prompt and is ok when it has no problems', async () => {
	await inFolder(readyFiles(), (dir) => {
		const out = cardCommand(dir, 'h-sorting-algorithm');
		assert.equal(out.ok, true);
		const shown = cardText(first(readyTree()));
		assert.deepEqual(out.lines.slice(0, shown.length), shown);
	});
});

test('the card command prints a card with problems and is not ok', async () => {
	const stale = edit(readyFiles(), 'rarity/h-sorting-algorithm.json', (r) => {
		r.revision = 2;
	});
	await inFolder(stale, (dir) => {
		const out = cardCommand(dir, 'h-sorting-algorithm');
		assert.equal(out.ok, false);
		assert.ok(out.lines.includes('No current levels.'));
		assert.ok(out.lines.includes('Problems:'));
		assert.ok(out.lines.indexOf('Problems:') < out.lines.length - 1);
	});
});

test('the card command refuses a prompt that does not exist', async () => {
	await inFolder(readyFiles(), (dir) => {
		assert.deepEqual(cardCommand(dir, 'nope'), {
			lines: ['no such prompt: nope'],
			ok: false,
		});
	});
});

const lined = (texts: string[]) =>
	texts.map((text, i) => ({ label: `Answer ${i}`, text }));

test('wording notes: a run of five words in five or more lines is one note, with the count and the closing note', () => {
	const lines = lined([
		...Array.from(
			{ length: 6 },
			(_, i) => `Alpha beta gamma delta epsilon, case ${i}.`,
		),
		'Nothing alike here at all',
	]);
	assert.deepEqual(wordingNotes(lines), [
		'repeated in 6 lines: "alpha beta gamma delta epsilon"',
		'6 of 7 lines hold a run of five words that four or more other lines also hold',
	]);
});

test('wording notes: four lines are not enough', () => {
	const lines = lined(
		Array.from({ length: 4 }, (_, i) => `Alpha beta gamma delta epsilon ${i}`),
	);
	assert.deepEqual(wordingNotes(lines), []);
});

test('wording notes: seven shared words in a row make one note, not three', () => {
	const lines = lined(
		Array.from({ length: 6 }, (_, i) => `a1 b2 c3 d4 e5 f6 g7 tail${i}`),
	);
	assert.deepEqual(wordingNotes(lines), [
		'repeated in 6 lines: "a1 b2 c3 d4 e5"',
		'6 of 6 lines hold a run of five words that four or more other lines also hold',
	]);
});

test('wording notes: at most three runs, most lines first, and a line that names its source', () => {
	const group = (words: string, n: number, count: number) =>
		Array.from({ length: count }, (_, i) => `${words} x${n}${i}`);
	const lines = lined([
		...group('one two three four five', 1, 5),
		...group('six seven eight nine ten', 2, 6),
		...group('eleven twelve thirteen fourteen fifteen', 3, 5),
		...group('sixteen seventeen eighteen nineteen twenty', 4, 5),
		'Taken from Wikidata, it says',
		'The Wikipedia article says so',
	]);
	const notes = wordingNotes(lines);
	assert.equal(notes[0], 'repeated in 6 lines: "six seven eight nine ten"');
	assert.equal(notes.filter((n) => n.startsWith('repeated in')).length, 3);
	assert.deepEqual(notes.slice(3), [
		'21 of 23 lines hold a run of five words that four or more other lines also hold',
		'Answer 21: names a source ("wikidata")',
		'Answer 22: names a source ("wikipedia")',
	]);
});

test('wording notes: a source alone gives its note and nothing else', () => {
	assert.deepEqual(
		wordingNotes([{ label: 'Lisp', text: 'Listed in Wikidata as a language' }]),
		['Lisp: names a source ("wikidata")'],
	);
});

test('the card command ends with the wording section when lines repeat, and has none otherwise', async () => {
	await inFolder(readyFiles(), (dir) => {
		const out = cardCommand(dir, 'h-sorting-algorithm');
		const at = out.lines.indexOf('Wording to look at:');
		assert.ok(at > 0);
		assert.ok(out.lines.slice(at + 1).every((l) => l.startsWith('  ')));
		assert.ok(out.lines[at + 1]?.startsWith('  repeated in '));
	});
	const varied = edit(readyFiles(), 'sets/sorts.json', (set) => {
		for (const [i, e] of set.entities.entries()) {
			e.explain = {
				standard: ['a', 'b', 'c', 'd', 'e', 'f']
					.map((k) => `w${i}${k}`)
					.join(' '),
			};
		}
	});
	await inFolder(varied, (dir) => {
		const out = cardCommand(dir, 'h-sorting-algorithm');
		assert.ok(!out.lines.includes('Wording to look at:'));
	});
});

const CHANNEL = 'sort-b';

function trapFiles(
	over: {
		aliases?: string[];
		forms?: string[];
		affixes?: string[];
		answers?: number;
	} = {},
): Record<string, string> {
	const files = edit(
		readyFiles({ answers: over.answers }),
		'prompts/hard/h-sorting-algorithm.json',
		(p) => {
			p.affixes = over.affixes ?? ['browser'];
			p.invalid = [
				{
					id: 'wii',
					forms: over.forms ?? ['wii'],
					reason: 'a console',
					duringPlay: true,
				},
			];
		},
	);
	return edit(files, 'sets/sorts.json', (set) => {
		const e = set.entities.find((x: { id: string }) => x.id === CHANNEL);
		e.label = 'Internet Channel';
		e.aliases = over.aliases ?? ['Wii Internet Channel'];
	});
}

async function notesOf(files: Record<string, string>): Promise<string[]> {
	return inFolder(files, (dir) => {
		const { tree } = loadTree(dir);
		const [prompt] = tree.prompts;
		assert.ok(prompt);
		return trapNotes(tree, prompt);
	});
}

test('trap notes: a wrong form that no text with an affix word carries to an answer named by it gets a note, until the answer takes such a text as a name', async () => {
	assert.deepEqual(await notesOf(trapFiles()), [
		'"wii" is a wrong answer, and with an affix word (as in "wii browser") it never reaches Internet Channel, also called "Wii Internet Channel"',
	]);
	assert.deepEqual(
		await notesOf(
			trapFiles({ aliases: ['Wii Internet Channel', 'Wii Browser'] }),
		),
		[],
	);
});

test('trap notes: an answer reached by the form with an affix word is no trap, as with Baidu and Baidu Browser', async () => {
	const files = edit(
		trapFiles({ forms: ['baidu'], aliases: [] }),
		'sets/sorts.json',
		(set) => {
			const e = set.entities.find((x: { id: string }) => x.id === CHANNEL);
			e.label = 'Baidu Browser';
		},
	);
	assert.deepEqual(await notesOf(files), []);
});

test('trap notes: no answer name holds the form, or the form is an affix word, gives none', async () => {
	assert.deepEqual(await notesOf(trapFiles({ forms: ['zzyzx'] })), []);
	assert.deepEqual(
		await notesOf(
			trapFiles({ forms: ['browser'], aliases: ['Browser Channel'] }),
		),
		[],
	);
});

test('trap notes: a label that holds the form is written as the answer called that', async () => {
	assert.deepEqual(
		await notesOf(trapFiles({ forms: ['internet'], aliases: [] })),
		[
			'"internet" is a wrong answer, and with an affix word (as in "internet browser") it never reaches the answer called "Internet Channel"',
		],
	);
});

function labelled(
	names: string[],
	forms: string[] = ['wii'],
	invalid?: { id: string; forms: string[] }[],
): Record<string, string> {
	const files = edit(
		trapFiles({ forms }),
		'prompts/hard/h-sorting-algorithm.json',
		(p) => {
			if (invalid === undefined) return;
			p.invalid = invalid.map((w) => ({
				...w,
				reason: 'a reason',
				duringPlay: true,
			}));
		},
	);
	return edit(files, 'sets/sorts.json', (set) => {
		set.entities[1].aliases = [];
		names.forEach((name, i) => {
			const e = set.entities[i + 1];
			e.label = name;
			e.aliases = [];
		});
	});
}

test('trap notes: three answers that hold one wrong form give one note naming all three', async () => {
	assert.deepEqual(
		await notesOf(labelled(['Wii Alpha', 'Wii Beta', 'Wii Gamma'])),
		[
			'"wii browser" is told the reason for "wii", but 3 answers carry that word: Wii Alpha, Wii Beta, Wii Gamma',
		],
	);
});

test('trap notes: five answers give three labels and and 2 more', async () => {
	assert.deepEqual(
		await notesOf(
			labelled(['Wii Alpha', 'Wii Beta', 'Wii Gamma', 'Wii Delta', 'Wii Eps']),
		),
		[
			'"wii browser" is told the reason for "wii", but 5 answers carry that word: Wii Alpha, Wii Beta, Wii Gamma and 2 more',
		],
	);
});

test('trap notes: two wrong forms come out with the larger group first, equal groups in the order of the prompt', async () => {
	const names = ['Wii Alpha', 'Wii Beta', 'Zed One', 'Zed Two', 'Zed Three'];
	const two = (a: string, b: string) =>
		notesOf(
			labelled(
				names,
				[a],
				[
					{ id: 'first', forms: [a] },
					{ id: 'second', forms: [b] },
				],
			),
		);
	assert.deepEqual(await two('wii', 'zed'), [
		'"zed browser" is told the reason for "zed", but 3 answers carry that word: Zed One, Zed Two, Zed Three',
		'"wii browser" is told the reason for "wii", but 2 answers carry that word: Wii Alpha, Wii Beta',
	]);
	const equal = await notesOf(
		labelled(
			['Wii Alpha', 'Wii Beta', 'Zed One', 'Zed Two'],
			['wii'],
			[
				{ id: 'second', forms: ['zed'] },
				{ id: 'first', forms: ['wii'] },
			],
		),
	);
	assert.deepEqual(
		equal.map((n) => n.slice(0, 12)),
		['"zed browser', '"wii browser'],
	);
});

test('trap notes: every group is printed, with no cap and no closing count', async () => {
	const names = Array.from({ length: 12 }, (_, i) => `Form${i} Thing`);
	const notes = await notesOf(
		labelled(
			names.flatMap((n) => [n, n.replace('Thing', 'Other')]),
			['form0'],
			names.map((_, i) => ({ id: `w${i}`, forms: [`form${i}`] })),
		),
	);
	assert.equal(notes.length, 12);
	assert.ok(notes.every((n) => n.includes('but 2 answers carry that word')));
});

test('the card command lists names to look at after the wording, and nothing when there is no trap', async () => {
	await inFolder(trapFiles(), (dir) => {
		const out = cardCommand(dir, 'h-sorting-algorithm');
		const at = out.lines.indexOf('Names to look at:');
		assert.ok(at > 0);
		assert.equal(
			out.lines[at + 1],
			'  "wii" is a wrong answer, and with an affix word (as in "wii browser") it never reaches Internet Channel, also called "Wii Internet Channel"',
		);
		assert.ok(out.lines.indexOf('Wording to look at:') < at);
		const next = out.lines.findIndex((l, i) => i > at && !l.startsWith('  '));
		assert.equal(next < 0 ? 'end' : out.lines[next], 'Problems:');
	});
	await inFolder(trapFiles({ forms: ['zzyzx'] }), (dir) => {
		const out = cardCommand(dir, 'h-sorting-algorithm');
		assert.ok(!out.lines.includes('Names to look at:'));
	});
});

test('the card command shows each panelOnly answer with its label and reason, and nothing for a prompt without the field', async () => {
	const files = edit(
		readyFiles(),
		'prompts/hard/h-sorting-algorithm.json',
		(p) => {
			p.panelOnly = [
				{
					id: 'sort-b',
					reason: 'Its article is about a whole family of sorts',
				},
			];
		},
	);
	await inFolder(files, (dir) => {
		const out = cardCommand(dir, 'h-sorting-algorithm');
		assert.ok(out.lines.includes('Ranked on the panel alone:'));
		assert.ok(
			out.lines.includes(
				'  Sort B: Its article is about a whole family of sorts',
			),
		);
	});
	await inFolder(readyFiles(), (dir) => {
		const out = cardCommand(dir, 'h-sorting-algorithm');
		assert.ok(!out.lines.some((l) => /panel alone/.test(l)));
	});
});

test('the card carries the wording notes, the answers ranked on the panel alone and the names to look at, and the command prints the card as it is', async () => {
	const files = edit(
		trapFiles(),
		'prompts/hard/h-sorting-algorithm.json',
		(p) => {
			p.panelOnly = [
				{
					id: 'sort-c',
					reason: 'Its article is about a whole family of sorts',
				},
			];
		},
	);
	await inFolder(files, (dir) => {
		const { tree, problems } = checkLoaded(dir);
		const [card] = cardsOf(tree, problems);
		assert.ok(card);
		assert.ok(card.wording[0]?.startsWith('repeated in '));
		assert.deepEqual(card.panelOnly, [
			{
				label: 'Sort C',
				reason: 'Its article is about a whole family of sorts',
			},
		]);
		assert.deepEqual(card.names, trapNotes(tree, tree.prompts[0] ?? never()));
		assert.equal(card.names.length, 1);
		const out = cardCommand(dir, 'h-sorting-algorithm');
		assert.deepEqual(out.lines, cardText(card));
		const lines = cardText(card);
		for (const { title, lines: body } of noteSections(card)) {
			const at = lines.indexOf(`${title}:`);
			assert.ok(at > 0, title);
			assert.deepEqual(
				lines.slice(at + 1, at + 1 + body.length),
				body.map((l) => `  ${l}`),
			);
		}
		assert.deepEqual(
			noteSections(card).map((s) => s.title),
			['Wording to look at', 'Ranked on the panel alone', 'Names to look at'],
		);
		assert.ok(isReply(wire(cardsReply(tree, problems))));
	});
	const plain = first(readyTree());
	assert.deepEqual([plain.panelOnly, plain.names], [[], []]);
	assert.deepEqual(noteSections({ ...plain, wording: [] }), []);
});

function never(): never {
	throw new Error('no prompt');
}

test('a level with one answer says 1 answer, on the page and in the command', () => {
	const one = { level: 3, answers: 1, share: 0.104, target: 0.125 };
	assert.equal(
		levelLine(one),
		'level 3: 1 answer, 10% of players (target 13%)',
	);
	assert.equal(
		levelLine({ ...one, answers: 2 }),
		'level 3: 2 answers, 10% of players (target 13%)',
	);
	const card = first(readyTree());
	const lines = cardText({ ...card, levels: [one] });
	assert.ok(lines.includes('  level 3: 1 answer, 10% of players (target 13%)'));
	const page = readFileSync('src/dev/cards/Cards.tsx', 'utf8');
	assert.match(page, /levelLine\(l\)/);
	assert.match(page, /noteSections\(card\)/);
});

test('the page refuses a card without its notes', () => {
	for (const key of ['wording', 'panelOnly', 'names']) {
		const reply = wire(cardsReply(readyTree(), [])) as {
			cards: Record<string, unknown>[];
		};
		const card = reply.cards[0];
		assert.ok(card);
		delete card[key];
		assert.equal(isReply(reply), false, key);
	}
	const reply = wire(cardsReply(readyTree(), [])) as {
		cards: Record<string, unknown>[];
	};
	const card = reply.cards[0];
	assert.ok(card);
	card.panelOnly = [{ label: 'a' }];
	assert.equal(isReply(reply), false);
});

test('the card of a prompt that shows an answer under another label lists it with that label and line', () => {
	const tree = shapeTree(readFiles(sharedFiles()).raw).tree;
	const cards = cardsOf(tree, []);
	const shown = cards.find((c) => c.id === 'h-shared');
	const owner = cards.find((c) => c.id === 'h-sorting-algorithm');
	assert.ok(shown && owner);
	assert.deepEqual(shown.eggs, [{ label: SHOWN_LABEL, about: SHOWN_LINE }]);
	assert.ok(!owner.eggs.some((e) => e.label === SHOWN_LABEL));
	assert.equal(owner.top[0]?.label, 'Quicksort');
	const lines = cardText(shown);
	assert.ok(
		lines.includes(`  ${SHOWN_LABEL}: ${SHOWN_LINE}`),
		lines.join('\n'),
	);
	assert.ok(!lines.some((l) => l.includes('Quicksort')));
});

const words = (n: number) =>
	Array.from({ length: n }, (_, i) => `w${i}`).join(' ');

test('the cuts are 300 characters, 5 forms and 10 notes', () => {
	assert.deepEqual(CARD_CUTS, { scope: 300, forms: 5, groups: 10, notes: 10 });
});

test('a scope of 300 characters is printed whole, and a longer one is cut at a word with its length', () => {
	const exact = 'a'.repeat(300);
	assert.equal(cutScope(exact), exact);
	const long = `${'abcd '.repeat(60)}tail`;
	assert.equal(long.length, 304);
	const cut = cutScope(long);
	assert.equal(
		cut,
		`${'abcd '.repeat(59)}abcd… (304 characters; --all shows the whole)`,
	);
	const odd = `${'abcdefgh '.repeat(40)}`;
	const head = cutScope(odd).split('…')[0] ?? '';
	assert.ok(odd.startsWith(head));
	assert.ok(head.length <= 300);
	assert.ok(head.endsWith('abcdefgh'));
	assert.equal(
		cutScope(`${'x'.repeat(299)} yz`),
		`${'x'.repeat(299)}… (302 characters; --all shows the whole)`,
	);
});

test('five forms are printed whole, and more give the first five and the rest counted', () => {
	assert.equal(cutForms(['a', 'b', 'c', 'd', 'e']), 'a, b, c, d, e');
	assert.equal(
		cutForms(['a', 'b', 'c', 'd', 'e', 'f', 'g']),
		'a, b, c, d, e, +2 more',
	);
});

test('ten notes are printed whole, and more give the first ten and the rest counted', () => {
	const ten = Array.from({ length: 10 }, (_, i) => `n${i}`);
	assert.deepEqual(cutNotes(ten), ten);
	assert.deepEqual(cutNotes([...ten, 'x', 'y', 'z']), [...ten, 'and 3 more']);
});

function heavy() {
	const card = first(readyTree());
	return {
		...card,
		scope: `${words(120)} end`,
		invalid: [
			{
				forms: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'],
				reason: 'many',
				duringPlay: true,
			},
		],
		names: Array.from({ length: 13 }, (_, i) => `name ${i}`),
	};
}

test('the card as text is cut: scope, forms and notes each say how much is left out', () => {
	const card = heavy();
	const lines = cardText(card);
	assert.equal(lines[2], `Scope: ${cutScope(card.scope)}`);
	assert.ok(lines[2]?.endsWith('--all shows the whole)'));
	assert.ok(lines.includes('  a, b, c, d, e, +3 more: many'));
	const at = lines.indexOf('Names to look at:');
	assert.deepEqual(lines.slice(at + 1, at + 12), [
		...card.names.slice(0, 10).map((n) => `  ${n}`),
		'  and 3 more',
	]);
});

test('with all, the card as text prints scope, forms and notes whole', () => {
	const card = heavy();
	const lines = cardText(card, true);
	assert.equal(lines[2], `Scope: ${card.scope}`);
	assert.ok(lines.includes('  a, b, c, d, e, f, g, h: many'));
	const at = lines.indexOf('Names to look at:');
	assert.deepEqual(
		lines.slice(at + 1, at + 14),
		card.names.map((n) => `  ${n}`),
	);
	assert.ok(!lines.some((l) => /\+\d+ more|^ {2}and \d+ more$/.test(l)));
});

test('a card that needs no cut prints the same with and without all, as before', () => {
	const card = first(readyTree());
	assert.equal(isCut(card), false);
	assert.deepEqual(cardText(card, true), cardText(card));
	assert.equal(
		cardText(card)[2],
		'Scope: Any published algorithm whose purpose is to put a list in order. Joke sorts count.',
	);
	assert.ok(
		cardText(card).includes(
			'  Wrong 1: Not a sorting algorithm, only a test answer number 1',
		),
	);
});

test('isCut is true when any one of the three is cut', () => {
	const card = heavy();
	const plain = first(readyTree());
	assert.equal(isCut(card), true);
	assert.equal(isCut({ ...plain, scope: 'a'.repeat(301) }), true);
	assert.equal(isCut({ ...plain, scope: 'a'.repeat(300) }), false);
	assert.equal(
		isCut({ ...plain, invalid: [{ forms: ['1', '2', '3', '4', '5', '6'] }] }),
		true,
	);
	assert.equal(
		isCut({ ...plain, invalid: [{ forms: ['1', '2', '3', '4', '5'] }] }),
		false,
	);
	assert.equal(isCut({ ...plain, names: words(11).split(' ') }), true);
	assert.equal(isCut({ ...plain, names: words(10).split(' ') }), false);
});

test('the card command cuts by default and prints the whole with all', async () => {
	const files = edit(
		readyFiles(),
		'prompts/hard/h-sorting-algorithm.json',
		(p) => {
			p.scope = `${words(120)} end`;
		},
	);
	await inFolder(files, (dir) => {
		const cut = cardCommand(dir, 'h-sorting-algorithm');
		assert.ok(cut.lines[2]?.endsWith('--all shows the whole)'));
		const whole = cardCommand(dir, 'h-sorting-algorithm', true);
		assert.equal(whole.lines[2], `Scope: ${words(120)} end`);
	});
});

test('the card command line takes --all and nothing else after the prompt', () => {
	const source = readFileSync('tools/content/card.ts', 'utf8');
	assert.match(source, /--all/);
	assert.match(
		source,
		/usage: node tools\/content\/card\.ts <prompt> \[--all\]/,
	);
});

test('the card command line takes --all before or after the prompt', () => {
	assert.deepEqual(cardArgs(['p']), { prompt: 'p', all: false });
	assert.deepEqual(cardArgs(['p', '--all']), { prompt: 'p', all: true });
	assert.deepEqual(cardArgs(['--all', 'p']), { prompt: 'p', all: true });
	assert.equal(cardArgs([]), null);
	assert.equal(cardArgs(['--all']), null);
	assert.equal(cardArgs(['p', 'q']), null);
	assert.equal(cardArgs(['p', '--all', '--all']), null);
	assert.equal(cardArgs(['p', '--some']), null);
});

test('trap notes: a wrong form that already holds the affix word gets no note', async () => {
	const files = edit(
		trapFiles({
			forms: ['wii browser'],
			aliases: ['Wii Browser Channel'],
			affixes: ['browser'],
		}),
		'prompts/hard/h-sorting-algorithm.json',
		() => {},
	);
	assert.deepEqual(await notesOf(files), []);
});

test('the page cuts with the same helpers and offers the whole card on a button per card', () => {
	const page = readFileSync('src/dev/cards/Cards.tsx', 'utf8');
	assert.match(page, /cutScope\(card\.scope\)/);
	assert.match(page, /cutForms\(w\.forms\)/);
	assert.match(page, /cutNotes\(section\.lines\)/);
	assert.match(page, /isCut\(card\)/);
	assert.match(page, /<Button onClick=\{\(\) => setWhole\(!whole\)\}>/);
	assert.match(
		readFileSync('src/ui/kit/Button.tsx', 'utf8'),
		/<button\s+type="button"/,
	);
	assert.match(page, /Show the whole card/);
	assert.match(page, /Show less/);
	const view = page.slice(page.indexOf('function CardView'));
	assert.match(view.slice(0, 200), /useState\(false\)/);
});

const groupsOf = (n: number) =>
	Array.from({ length: n }, (_, i) => ({
		forms: [`form${i}`],
		reason: `reason ${i}`,
		duringPlay: true,
	}));

test('ten groups of wrong answers are whole, more give ten and a line that reads right for one and many', () => {
	const ten = groupsOf(10);
	assert.deepEqual(cutGroups(ten), { shown: ten, more: null });
	const eleven = groupsOf(11);
	assert.deepEqual(cutGroups(eleven), {
		shown: eleven.slice(0, 10),
		more: 'and 1 more group of wrong answers',
	});
	assert.equal(
		cutGroups(groupsOf(92)).more,
		'and 82 more groups of wrong answers',
	);
});

test('the card as text prints ten groups and the count of the rest, and all prints every group', () => {
	const card = { ...first(readyTree()), invalid: groupsOf(12) };
	const lines = cardText(card);
	const at = lines.indexOf('Known wrong answers:');
	assert.deepEqual(lines.slice(at + 1, at + 12), [
		...groupsOf(10).map((g) => `  ${g.forms[0]}: ${g.reason}`),
		'  and 2 more groups of wrong answers',
	]);
	assert.equal(lines[at + 12], 'From the rare end:');
	const whole = cardText(card, true);
	const from = whole.indexOf('Known wrong answers:');
	assert.deepEqual(
		whole.slice(from + 1, from + 13),
		groupsOf(12).map((g) => `  ${g.forms[0]}: ${g.reason}`),
	);
	assert.ok(!whole.some((l) => l.includes('more groups')));
});

test('a card cut only by its groups is cut, and ten groups are not', () => {
	const plain = first(readyTree());
	assert.equal(isCut({ ...plain, invalid: groupsOf(11) }), true);
	assert.equal(isCut({ ...plain, invalid: groupsOf(10) }), false);
});

test('the page cuts the groups with the same helper', () => {
	const page = readFileSync('src/dev/cards/Cards.tsx', 'utf8');
	assert.match(page, /cutGroups\(card\.invalid\)/);
});
