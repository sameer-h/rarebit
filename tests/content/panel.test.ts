import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hash32 } from '../../src/content/scramble.ts';
import {
	AUDIENCE,
	panelBrief,
	panelProblems,
	panelScores,
	readRun,
	readTopUp,
	runSeed,
	topUpBrief,
} from '../../tools/content/panel.ts';
import { shuffled } from '../../tools/content/random.ts';
import type { PanelFile } from '../../tools/content/types.ts';
import { SHOWN_LINE, samplePanel, samplePrompt } from './sample.ts';

test('the hash is FNV-1a', () => {
	assert.equal(hash32(''), 0x811c9dc5);
	assert.equal(hash32('2026-12-18/standard.play'), 754157169);
	assert.equal(hash32('2026-12-18/hard.reveal'), 3237678622);
});

test('a shuffle is a rearrangement, the same for the same seed', () => {
	const ids = Array.from({ length: 20 }, (_, i) => `a${i}`);
	const once = shuffled(ids, 7);
	assert.deepEqual([...once].sort(), [...ids].sort());
	assert.deepEqual(shuffled(ids, 7), once);
	assert.equal(ids[0], 'a0');
	assert.ok(
		[1, 2, 3, 4, 5].some((seed) => shuffled(ids, seed).join() !== once.join()),
	);
});

test("a run's brief shows the answers in that run's order and asks for one object", () => {
	const { prompt, members } = samplePrompt();
	const brief = panelBrief(prompt, members, 2);
	const order = shuffled(members, runSeed(prompt.id, prompt.revision, 2)).map(
		(m) => `${m.id} | ${m.label}`,
	);
	assert.ok(brief.includes(order.join('\n')));
	assert.ok(brief.includes(prompt.text) && brief.includes(AUDIENCE.hard));
	assert.ok(brief.includes(prompt.scope));
	assert.match(brief, /"crowd"/);
	assert.ok(
		brief.includes(
			[
				'0 = almost nobody in this audience has heard of it',
				'1 = specialists only',
				'2 = recognised by many and named by few',
				'3 = commonly known',
				'4 = among the first to mind',
			].join('\n'),
		),
	);
	assert.notEqual(panelBrief(prompt, members, 3), brief);
});

const SKELETON =
	'{"crowd": {"<id>": 40, "other": 10, "blank": 5}, "familiarity": {"<id>": 3}, "picks": ["<id>"]}';

test('the brief ends with the reply skeleton and three reminders', () => {
	const { prompt, members } = samplePrompt();
	const brief = panelBrief(prompt, members, 1);
	assert.ok(brief.includes(SKELETON));
	assert.match(brief, /never a label/);
	assert.match(brief, /whole number from 0 to 4/);
	assert.match(brief, /exactly 100/);
	assert.ok(brief.indexOf(SKELETON) > brief.indexOf(members[0]?.label ?? ''));
	assert.deepEqual(readRun(SKELETON), {
		crowd: { '<id>': 40, other: 10, blank: 5 },
		familiarity: { '<id>': 3 },
		picks: ['<id>'],
	});
});

test('an id such as constructor is read as an own key only', () => {
	const { file, ids } = samplePanel();
	const withId = [...ids, 'constructor'];
	const unrated = panelProblems(file, withId);
	for (const n of [1, 2, 3, 4, 5]) {
		assert.ok(
			unrated.includes(`run ${n}: constructor is not rated`),
			String(n),
		);
	}
	assert.equal(panelScores(file, withId).get('constructor'), 0);

	const rated = structuredClone(file);
	for (const r of rated.runs) {
		r.familiarity = { ...r.familiarity, constructor: 3 };
		r.crowd = { ...r.crowd, other: 10, constructor: 10 };
	}
	assert.deepEqual(panelProblems(rated, withId), []);
	assert.equal(panelScores(rated, withId).get('constructor'), 3.1);
});

test('a brief never says which run it is or that others exist', () => {
	const { prompt, members } = samplePrompt();
	const brief = panelBrief(prompt, members, 4);
	assert.doesNotMatch(brief, /\brun\b|\bruns\b|panel|other (model|run|rater)/i);
});

test('a reply is read from its first brace to its last', () => {
	assert.deepEqual(
		readRun(
			'Here you go:\n{"crowd":{"other":100},"familiarity":{},"picks":[]}\nDone.',
		),
		{ crowd: { other: 100 }, familiarity: {}, picks: [] },
	);
	assert.equal(readRun('no object here'), null);
	assert.equal(readRun('{ not json }'), null);
	assert.equal(readRun('{"a":1} and {"b":2}'), null);
});

test('a complete panel has no problems, and each kind of gap is named', () => {
	const { file, ids } = samplePanel();
	assert.deepEqual(panelProblems(file, ids), []);
	const cases: [(f: PanelFile) => void, RegExp][] = [
		[
			(f) => {
				f.runs.pop();
			},
			/run 5/,
		],
		[
			(f) => {
				delete f.runs[0]?.familiarity[ids[0] ?? ''];
			},
			/run 1.*not rated/,
		],
		[
			(f) => {
				const r = f.runs[0];
				if (r) r.familiarity.stranger = 1;
			},
			/run 1.*stranger/,
		],
		[
			(f) => {
				const r = f.runs[1];
				if (r) r.crowd = { other: 99 };
			},
			/run 2.*100/,
		],
		[
			(f) => {
				const r = f.runs[2];
				if (r) r.picks = ['stranger'];
			},
			/run 3.*stranger/,
		],
		[
			(f) => {
				const r = f.runs[3];
				if (r) r.seed += 1;
			},
			/run 4.*seed/,
		],
	];
	for (const [change, message] of cases) {
		const copy = structuredClone(file);
		change(copy);
		assert.ok(
			panelProblems(copy, ids).some((p) => message.test(p)),
			String(message),
		);
	}
});

test('a score is mean familiarity plus the mean share of the crowd', () => {
	const file: PanelFile = {
		prompt: 'p',
		revision: 1,
		runs: [
			{
				run: 1,
				seed: 0,
				crowd: { a: 40, other: 60 },
				familiarity: { a: 4, b: 2 },
				picks: [],
			},
			{
				run: 2,
				seed: 0,
				crowd: { a: 30, other: 70 },
				familiarity: { a: 3, b: 2 },
				picks: [],
			},
		],
	};
	assert.deepEqual(
		[...panelScores(file, ['a', 'b'])],
		[
			['a', 3.85],
			['b', 2],
		],
	);
});

test('an id with no rating counts 0, and the map keeps the order of ids', () => {
	const file: PanelFile = {
		prompt: 'p',
		revision: 1,
		runs: [
			{
				run: 1,
				seed: 0,
				crowd: { other: 100 },
				familiarity: { b: 4 },
				picks: [],
			},
		],
	};
	assert.deepEqual(
		[...panelScores(file, ['b', 'a'])],
		[
			['b', 4],
			['a', 0],
		],
	);
});

test('the brief ends its reminders by saying the form only shows its shape', () => {
	const { prompt, members } = samplePrompt();
	const brief = panelBrief(prompt, members, 1);
	assert.match(brief, /only show its shape/);
	assert.ok(
		brief.endsWith(
			'- The numbers in the form above only show its shape; replace every one with your own judgement.',
		),
	);
});

function shownHorse() {
	const { prompt, members } = samplePrompt();
	const first = members[0];
	assert.ok(first !== undefined);
	first.label = 'Trojan horse';
	prompt.shown = { [first.id]: { label: 'Horse', line: SHOWN_LINE } };
	return { prompt, members, id: first.id };
}

test('both briefs list an answer under the label the prompt shows', () => {
	const { prompt, members, id } = shownHorse();
	const whole = panelBrief(prompt, members, 1);
	assert.ok(whole.includes(`${id} | Horse`));
	assert.ok(!whole.includes('Trojan horse'));
	const added = topUpBrief(prompt, members, [id], 1);
	assert.ok(added.includes(`${id} | Horse`));
	assert.ok(!added.includes('Trojan horse'));
});

test('a top-up brief marks the unrated answers in the run order and says how to reply', () => {
	const { prompt, members } = samplePrompt();
	const unrated = [members[3]?.id ?? '', members[7]?.id ?? ''];
	const brief = topUpBrief(prompt, members, unrated, 2);
	const order = shuffled(members, runSeed(prompt.id, prompt.revision, 2)).map(
		(m) =>
			unrated.includes(m.id)
				? `${m.id} | ${m.label} | RATE THIS ONE`
				: `${m.id} | ${m.label}`,
	);
	assert.ok(brief.includes(order.join('\n')));
	assert.ok(brief.includes(prompt.text) && brief.includes(prompt.scope));
	assert.ok(brief.includes(AUDIENCE.hard));
	assert.match(brief, /0 = almost nobody/);
	assert.match(brief, /4 = among the first to mind/);
	assert.match(brief, /12 answers/);
	assert.ok(brief.includes('{"familiarity": {"<id>": 2}, "head": ["<id>"]}'));
	assert.doesNotMatch(brief, /\brun\b|\bruns\b|panel|other (model|run|rater)/i);
	assert.notEqual(topUpBrief(prompt, members, unrated, 3), brief);
});

test('a top-up reply is read from its first brace to its last', () => {
	assert.deepEqual(readTopUp('ok\n{"familiarity":{"a":2},"head":[]}\nthanks'), {
		familiarity: { a: 2 },
		head: [],
	});
	assert.equal(readTopUp('nothing'), null);
	assert.equal(readTopUp('{ nope }'), null);
});
