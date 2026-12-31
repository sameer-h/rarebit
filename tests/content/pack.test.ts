import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { fixtureContent, type TestPrompt } from '../../src/content/fixture.ts';
import { CompileError } from '../../src/core/match/compile.ts';
import { createMatcher } from '../../src/core/match/judge.ts';
import type { Round } from '../../src/core/types.ts';
import {
	fingerprint,
	levelsOf,
	membersOf,
	packPrompt,
	ratingOf,
} from '../../tools/content/pack.ts';
import { shapeTree } from '../../tools/content/shape.ts';
import { readFiles } from '../../tools/content/tree.ts';
import {
	type Doc,
	edit,
	readyFiles,
	readyTree,
	relevel,
	SHOWN_LABEL,
	SHOWN_LINE,
	samplePrompt,
	sharedFiles,
} from './sample.ts';

const prompts = JSON.parse(
	readFileSync('tests/fixtures/match/prompts.json', 'utf8'),
) as Record<string, TestPrompt>;
const rounds = JSON.parse(
	readFileSync('tests/fixtures/round.json', 'utf8'),
) as Record<Round, string[]>;

test('a fingerprint follows what a player is shown, not where it was looked up', () => {
	const { members } = samplePrompt();
	const e = members[0];
	assert.ok(e);
	assert.match(fingerprint(e), /^[0-9a-f]{12}$/);
	assert.equal(
		fingerprint({ ...e, lookup: {}, sources: ['x'], wikidata: null }),
		fingerprint(e),
	);
	for (const changed of [
		{ ...e, label: 'Quick sort' },
		{ ...e, aliases: [] },
		{ ...e, link: null },
		{ ...e, explain: { hard: `${e.explain.hard} indeed` } },
		{ ...e, facts: {} },
	])
		assert.notEqual(fingerprint(changed), fingerprint(e));
});

test("a prompt's members are its set, then the borrowed ones, cut down by only", () => {
	const tree = readyTree();
	const prompt = tree.prompts[0];
	assert.ok(prompt);
	assert.equal(membersOf(tree, prompt).length, 40);
	assert.deepEqual(
		membersOf(tree, { ...prompt, only: ['sort-c', 'quicksort'] }).map(
			(m) => m.id,
		),
		['quicksort', 'sort-c'],
	);
});

test('the rating is the rarity file, and a missing piece is named', () => {
	const tree = readyTree();
	const prompt = tree.prompts[0];
	assert.ok(prompt);
	assert.deepEqual(ratingOf(tree, prompt), {
		rows: tree.rarity[0]?.answers,
		problems: [],
	});
	assert.match(
		ratingOf({ ...tree, signals: [] }, prompt).problems.join(),
		/no signals file for set sorts/,
	);
	assert.match(
		ratingOf({ ...tree, panels: [] }, prompt).problems.join(),
		/no panel file/,
	);
	assert.equal(levelsOf(tree, { ...prompt, revision: 2 }), null);
});

test('a packed prompt carries a card, lines, a list by rarity then name, and the best known answer of each level', () => {
	const tree = readyTree();
	const prompt = tree.prompts[0];
	assert.ok(prompt);
	const packed = packPrompt(tree, prompt);
	assert.equal(packed.card.id, 'h-sorting-algorithm');
	assert.equal(packed.card.count, 40);
	assert.equal(packed.card.hint, null);
	assert.equal(
		packed.about.quicksort,
		'Picks a pivot, splits the list around it and recurses; fast in practice, quadratic at worst',
	);
	assert.equal(packed.listed[0]?.bits, 8);
	assert.equal(packed.listed.at(-1)?.bits, 1);
	const sorted = [...packed.listed].sort(
		(a, b) =>
			b.bits - a.bits || (a.label < b.label ? -1 : a.label > b.label ? 1 : 0),
	);
	assert.deepEqual(packed.listed, sorted);
	assert.equal(packed.known.length, 7);
	assert.equal(packed.known[0], 'quicksort');
	assert.equal(
		packed.listed.find((a) => a.id === 'quicksort')?.link,
		'https://en.wikipedia.org/wiki/Quicksort',
	);
	assert.equal(packed.match.answers[0]?.id, 'quicksort');
});

test('the answer suggested for a level is one the formula put there, before any placed by hand', () => {
	const files = relevel(
		edit(readyFiles(), 'prompts/hard/h-sorting-algorithm.json', (p) => {
			p.overrides = [{ id: 'sort-e', level: 3, reason: 'moved by hand' }];
			p.picks = ['sort-c'];
		}),
	);
	const tree = shapeTree(readFiles(files).raw).tree;
	const prompt = tree.prompts[0];
	assert.ok(prompt);
	const packed = packPrompt(tree, prompt);
	assert.equal(packed.known[1], 'sort-f');
	assert.equal(packed.known[2], 'sort-m');
	const handOnly = edit(
		readyFiles(),
		'rarity/h-sorting-algorithm.json',
		(r) => {
			r.answers = r.answers.map((row: Doc) =>
				row.id === 'sort-l'
					? { ...row, level: 3 }
					: row.level === 3
						? { ...row, level: 4 }
						: row,
			);
		},
	);
	const moved = shapeTree(readFiles(handOnly).raw).tree;
	const movedPrompt = moved.prompts[0];
	assert.ok(movedPrompt);
	assert.equal(packPrompt(moved, movedPrompt).known[2], 'sort-l');
});

test('a standard prompt takes the plain line and a hard one falls back to it', () => {
	const tree = readyTree();
	const prompt = tree.prompts[0];
	const set = tree.sets[0];
	assert.ok(prompt && set?.entities[0]);
	set.entities[0].explain = {
		standard: 'The plain line, long enough to read as a sentence here',
	};
	assert.equal(
		packPrompt(tree, prompt).about.quicksort,
		'The plain line, long enough to read as a sentence here',
	);
});

test('a standard prompt whose entity has both lines takes the standard one', () => {
	const tree = readyTree({ round: 'standard' });
	const prompt = tree.prompts[0];
	const set = tree.sets[0];
	assert.ok(prompt && set?.entities[0]);
	assert.equal(prompt.round, 'standard');
	set.entities[0].explain = {
		standard: 'The plain line, long enough to read as a sentence here',
		hard: 'The technical line, long enough to read as a sentence here',
	};
	assert.equal(
		packPrompt(tree, prompt).about.quicksort,
		'The plain line, long enough to read as a sentence here',
	);
});

test('levels given by the caller replace the rarity file', () => {
	const tree = readyTree();
	const prompt = tree.prompts[0];
	assert.ok(prompt);
	const levels = new Map(membersOf(tree, prompt).map((m) => [m.id, 3]));
	const packed = packPrompt({ ...tree, rarity: [] }, prompt, levels);
	assert.equal(packed.match.answers.length, 40);
	assert.ok(packed.match.answers.every((a) => a.bits === 3));
	levels.delete('quicksort');
	assert.throws(
		() => packPrompt({ ...tree, rarity: [] }, prompt, levels),
		/h-sorting-algorithm.*quicksort/,
	);
});

test('prompt-only names, exact ids and wrong answers reach the matcher', () => {
	const tree = readyTree();
	const prompt = tree.prompts[0];
	assert.ok(prompt);
	const packed = packPrompt(tree, {
		...prompt,
		extra: { quicksort: ['qsort'] },
		exact: ['quicksort'],
	});
	assert.ok(packed.match.keys.some(([key]) => key === 'qsort'));
	assert.equal(packed.match.answers[0]?.exact, true);
	assert.equal(packed.match.invalid.length, 5);
});

test('an answer whose id is constructor is an answer like any other', () => {
	const files = edit(readyFiles(), 'sets/sorts.json', (s) => {
		s.entities[5].id = 'constructor';
	});
	const tree = shapeTree(readFiles(relevel(files)).raw).tree;
	const prompt = tree.prompts[0];
	assert.ok(prompt);
	const packed = packPrompt(tree, prompt);
	assert.equal(typeof packed.about.constructor, 'string');
	assert.ok(
		packed.listed.some(
			(a) => a.id === 'constructor' && typeof a.about === 'string',
		),
	);
	assert.ok(Object.hasOwn(packed.about, 'constructor'));
	assert.equal(ratingOf(tree, prompt).problems.length, 0);
});

test('packing without levels says which prompt, and a clash of names is a compile error', () => {
	const tree = readyTree();
	const prompt = tree.prompts[0];
	const set = tree.sets[0];
	assert.ok(prompt && set?.entities[1]);
	assert.throws(
		() => packPrompt({ ...tree, rarity: [] }, prompt),
		/h-sorting-algorithm/,
	);
	set.entities[1].aliases = ['Quicksort'];
	assert.throws(() => packPrompt(tree, prompt), CompileError);
});

test('a standard prompt carries a hint and a hard prompt does not', () => {
	const standard = readyTree({ round: 'standard' });
	const hard = readyTree({ round: 'hard' });
	const [a] = standard.prompts;
	const [b] = hard.prompts;
	assert.ok(a && b);
	assert.deepEqual(packPrompt(standard, a).card.hint, {
		first: 'Q',
		letters: 9,
	});
	assert.equal(packPrompt(hard, b).card.hint, null);
});

test('the test rounds list the same answers as before, with the new fields empty', async () => {
	const reveal = await fixtureContent(rounds, prompts).reveal('standard', 0);
	assert.ok(reveal);
	assert.equal(reveal.known.length, 6);
	assert.equal(reveal.known[0]?.length, 7);
	assert.deepEqual(Object.keys(reveal.answers[0]?.[0] ?? {}).sort(), [
		'about',
		'bits',
		'id',
		'label',
		'link',
		'pick',
	]);
});

test('within a level, names are listed without regard to case', () => {
	const files = edit(readyFiles(), 'sets/sorts.json', (s) => {
		const named: Record<string, string> = {
			'sort-b': 'Zig',
			'sort-c': 'awk',
			'sort-d': 'eBay',
			'sort-e': 'iPhone',
		};
		for (const e of s.entities) {
			if (Object.hasOwn(named, e.id)) e.label = named[e.id];
		}
	});
	const tree = shapeTree(readFiles(files).raw).tree;
	const prompt = tree.prompts[0];
	assert.ok(prompt);
	const levels = new Map(membersOf(tree, prompt).map((m) => [m.id, 3]));
	const packed = packPrompt(tree, prompt, levels);
	assert.deepEqual(
		packed.listed
			.map((a) => a.label)
			.filter((l) => ['Zig', 'awk', 'eBay', 'iPhone'].includes(l)),
		['awk', 'eBay', 'iPhone', 'Zig'],
	);
});

test("the hint starts with the label's first letter or digit", () => {
	const files = edit(
		readyFiles({ round: 'standard' }),
		'sets/sorts.json',
		(s) => {
			s.entities[0].label = '.NET';
			s.entities[0].aliases = [];
		},
	);
	const tree = shapeTree(readFiles(files).raw).tree;
	const prompt = tree.prompts[0];
	assert.ok(prompt);
	const levels = new Map(
		membersOf(tree, prompt).map((m) => [m.id, m.id === 'quicksort' ? 1 : 3]),
	);
	assert.deepEqual(packPrompt(tree, prompt, levels).card.hint, {
		first: 'N',
		letters: 3,
	});
});

test('a fingerprint without shown words is the value it always was, and with them it follows both', () => {
	const { members } = samplePrompt();
	const e = members[0];
	assert.ok(e);
	assert.equal(fingerprint(e, undefined), fingerprint(e));
	const shown = {
		label: 'Partitioner',
		line: 'A line about the answer as shown',
	};
	assert.match(fingerprint(e, shown), /^[0-9a-f]{12}$/);
	for (const changed of [
		{ label: 'Partitioner' },
		{ line: shown.line },
		{ ...shown, label: 'Splitter' },
		{ ...shown, line: `${shown.line} indeed` },
	])
		assert.notEqual(fingerprint(e, changed), fingerprint(e, shown));
	assert.notEqual(fingerprint(e, shown), fingerprint(e));
});

test('a shared entity shown under another label takes that label and line on that prompt only', () => {
	const tree = shapeTree(readFiles(sharedFiles()).raw).tree;
	const shown = tree.prompts.find((p) => p.id === 'h-shared');
	const owner = tree.prompts.find((p) => p.id === 'h-sorting-algorithm');
	assert.ok(shown && owner);
	const own = tree.sets
		.flatMap((s) => s.entities)
		.find((e) => e.id === 'quicksort');
	assert.ok(own);
	const there = packPrompt(tree, shown);
	const judgeThere = createMatcher(there.match);
	for (const input of [
		SHOWN_LABEL,
		SHOWN_LABEL.toLowerCase(),
		'quicksort',
		'Quick sort',
		'partition-exchange sort',
	]) {
		const verdict = judgeThere(input);
		assert.ok(
			verdict.kind === 'accept' && verdict.answer.id === 'quicksort',
			`${input}: ${JSON.stringify(verdict)}`,
		);
	}
	assert.equal(
		there.listed.find((l) => l.id === 'quicksort')?.label,
		SHOWN_LABEL,
	);
	assert.equal(there.about.quicksort, SHOWN_LINE);
	const here = packPrompt(tree, owner);
	const judgeHere = createMatcher(here.match);
	assert.equal(judgeHere(SHOWN_LABEL).kind, 'reject');
	assert.equal(judgeHere('quicksort').kind, 'accept');
	assert.equal(here.listed.find((l) => l.id === 'quicksort')?.label, own.label);
	assert.equal(here.about.quicksort, own.explain.hard);
});

test('a shown label alone keeps the entity line, a shown line alone keeps its label, and an own-label name adds nothing twice', () => {
	const tree = shapeTree(readFiles(sharedFiles()).raw).tree;
	const shown = tree.prompts.find((p) => p.id === 'h-shared');
	const own = tree.sets
		.flatMap((s) => s.entities)
		.find((e) => e.id === 'quicksort');
	assert.ok(shown && own);
	const only = (words: { label?: string; line?: string }) =>
		packPrompt(
			{ ...tree, prompts: [{ ...shown, shown: { quicksort: words } }] },
			{ ...shown, shown: { quicksort: words } },
		);
	const label = only({ label: 'Partitioner' });
	assert.equal(label.about.quicksort, own.explain.hard);
	const line = only({ line: SHOWN_LINE });
	assert.equal(line.listed.find((l) => l.id === 'quicksort')?.label, own.label);
	assert.equal(line.about.quicksort, SHOWN_LINE);
	const same = only({ label: 'Quick Sort', line: SHOWN_LINE });
	assert.equal(createMatcher(same.match)('quicksort').kind, 'accept');
});
