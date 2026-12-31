import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import fc from 'fast-check';
import {
	compilePrompt,
	type PromptSource,
} from '../../../src/core/match/compile.ts';
import { createMatcher, type Verdict } from '../../../src/core/match/judge.ts';
import { normalise } from '../../../src/core/match/normalise.ts';
import { randomWords } from './helpers.ts';

const prompts: Record<string, { text: string; match: PromptSource }> =
	JSON.parse(readFileSync('tests/fixtures/match/prompts.json', 'utf8'));
const table: {
	rows: {
		row: number;
		prompt: string;
		input: string;
		kind: string;
		ids?: string[];
	}[];
} = JSON.parse(readFileSync('tests/fixtures/match/table.json', 'utf8'));

const matchers = new Map(
	Object.entries(prompts).map(([name, p]) => [
		name,
		createMatcher(JSON.parse(JSON.stringify(compilePrompt(p.match).prompt))),
	]),
);
const judge = (prompt: string, input: string): Verdict =>
	(matchers.get(prompt) as (i: string) => Verdict)(input);
const ids = (v: Verdict) =>
	v.kind === 'accept' || v.kind === 'confirm'
		? [v.answer.id]
		: v.kind === 'ambiguous'
			? v.answers.map((a) => a.id).toSorted()
			: v.kind === 'invalid'
				? [v.id]
				: undefined;
const how = (prompt: string, input: string) => {
	const v = judge(prompt, input);
	return 'via' in v
		? `${v.kind} ${v.via}`
		: v.kind === 'reject'
			? `reject ${v.why}`
			: v.kind;
};

for (const row of table.rows)
	test(`row ${row.row}: ${row.prompt} ${JSON.stringify(row.input)} is ${row.kind}`, () => {
		const v = judge(row.prompt, row.input);
		assert.equal(v.kind, row.kind);
		assert.deepEqual(ids(v), row.ids);
	});

test('a plus that joins two keys is not read as part of either name', () => {
	const match = createMatcher(
		compilePrompt({
			id: 'keys',
			answers: [
				{ id: 'zoom', label: 'Ctrl+Plus', aliases: ['ctrl +'], bits: 3 },
				{ id: 'copy', label: 'Ctrl+C', aliases: ['ctrl c'], bits: 1 },
				{ id: 'settings', label: 'Cmd+Comma', bits: 4 },
				{ id: 'disney', label: 'Disney+', bits: 2 },
				{ id: 'java', label: 'Java', bits: 1 },
			],
		}).prompt,
	);
	const got = (input: string) => {
		const v = match(input);
		return `${v.kind} ${ids(v)?.join(' ') ?? ''}`.trim();
	};
	assert.equal(got('ctrl+f9'), 'reject');
	assert.equal(got('ctrl + f9'), 'reject');
	assert.equal(got('ctrl +'), 'accept zoom');
	assert.equal(got('ctrl++'), 'accept zoom');
	assert.equal(got('cmd+,'), 'accept settings');
	assert.equal(got('disney+ app'), 'confirm disney');
	assert.equal(got('java+disney+'), 'ambiguous disney java');
});

test('each rule answers for itself', () => {
	assert.equal(how('sorting', 'quick'), 'accept exact');
	assert.equal(how('sorting', 'the quicksort'), 'accept stripped');
	assert.equal(how('languages', 'pythons'), 'confirm plural');
	assert.equal(how('languages', 'pyhton'), 'confirm typo');
	assert.equal(how('unix', 'ls -la'), 'confirm contained');
	assert.equal(how('graph', 'bellman'), 'confirm partial');
	assert.equal(how('languages', 'java and javascript'), 'ambiguous contained');
	assert.equal(how('git', 'stase'), 'ambiguous typo');
	assert.equal(how('languages', 'schema'), 'reject blocked');
	assert.equal(
		how('languages', 'javascript or java or c or go'),
		'reject too-many',
	);
	assert.equal(how('languages', '   '), 'reject empty');
	assert.equal(how('languages', 'x'.repeat(61)), 'reject too-long');
	assert.equal(how('languages', 'x'.repeat(60)), 'reject no-match');
});
test('candidates come in a fixed order', () => {
	const typo = judge('git', 'stase');
	assert.deepEqual(typo.kind === 'ambiguous' && typo.answers, [
		{ id: 'stash', label: 'stash', bits: 4 },
		{ id: 'stage', label: 'stage', bits: 7 },
	]);
	const contained = judge('http', '404 forbidden');
	assert.deepEqual(
		contained.kind === 'ambiguous' && contained.answers.map((a) => a.id),
		['404', '403'],
	);
});
test('stripping also reaches typos, known wrong forms and blocked terms', () => {
	assert.equal(how('languages', 'the pyhton language'), 'confirm typo');
	assert.equal(how('sorting', 'bubbel sort algorithm'), 'confirm typo');
	assert.equal(judge('languages', 'the html').kind, 'invalid');
	assert.equal(how('languages', 'the schema'), 'reject blocked');
});
test('a word that several answers share matches none of them', () => {
	const shared: [string, string][] = [
		['structures', 'list'],
		['graph', 'first search'],
		['http', 'gateway'],
		['hashes', 'sha'],
		['sorting', 'sort'],
	];
	for (const [p, i] of shared)
		assert.equal(how(p, i), 'reject no-match', `${p} ${i}`);
	assert.deepEqual(ids(judge('structures', 'linked')), ['linked-list']);
	assert.deepEqual(ids(judge('http', 'internal')), ['500']);
});
test('digits are never corrected, and a four-letter answer is never guessed at', () => {
	const strict: [string, string][] = [
		['hashes', 'sha257'],
		['hashes', 'blake'],
		['http', '4044'],
		['unix', 'ehco'],
		['languages', 'pearl'],
		['languages', 'jave'],
	];
	for (const [p, i] of strict)
		assert.equal(judge(p, i).kind, 'reject', `${p} ${i}`);
});
test('a prompt can turn typos off, and an answer can refuse them', () => {
	assert.equal(judge('http', 'teapott').kind, 'reject');
	const m = createMatcher(
		compilePrompt({
			id: 'x',
			answers: [
				{ id: 'kotlin', label: 'Kotlin', bits: 4, exact: true },
				{ id: 'python', label: 'Python', bits: 1 },
			],
		}).prompt,
	);
	assert.deepEqual(
		[m('kotlen').kind, m('kotlin').kind, m('pyhton').kind],
		['reject', 'accept', 'confirm'],
	);
});
test('text the matcher did not expect is judged like any other', () => {
	for (const i of [
		'constructor',
		'toString',
		'__proto__',
		'hasOwnProperty',
		'valueOf',
	])
		assert.deepEqual(
			judge('languages', i),
			{ kind: 'reject', why: 'no-match' },
			i,
		);
	for (const i of [
		'py\u2060thon',
		'py\u00adthon',
		'python 🐍',
		'  PYTHON\n',
		'Ｐｙｔｈｏｎ',
	])
		assert.deepEqual(ids(judge('languages', i)), ['python'], JSON.stringify(i));
	assert.deepEqual(ids(judge('graph', 'Boruvka')), ['boruvka']);
});
test('every authored form is accepted as its own answer', () => {
	for (const [name, p] of Object.entries(prompts))
		for (const a of p.match.answers)
			for (const form of [a.label, ...(a.aliases ?? [])]) {
				const v = judge(name, form);
				assert.equal(v.kind, 'accept', `${name} ${form}`);
				assert.deepEqual(ids(v), [a.id], `${name} ${form}`);
			}
});
test('a one-edit change to an answer is accepted as another answer only when it is exactly that answer’s key', () => {
	const cases = Object.entries(prompts).flatMap(([name, p]) => {
		const c = compilePrompt(p.match).prompt;
		const owner = new Map([...c.keys, ...c.generated]);
		return c.keys.map(([key, a]) => ({
			name,
			key,
			id: c.answers[a]?.id,
			owner,
			answers: c.answers,
		}));
	});
	fc.assert(
		fc.property(
			fc.constantFrom(...cases),
			fc.nat(),
			fc.constantFrom('insert', 'replace', 'delete', 'swap'),
			fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz0123456789'),
			({ name, key, id, owner, answers }, at, edit, ch) => {
				const i = at % (key.length + 1);
				const changed =
					edit === 'insert'
						? key.slice(0, i) + ch + key.slice(i)
						: edit === 'replace'
							? key.slice(0, i) + ch + key.slice(i + 1)
							: edit === 'delete'
								? key.slice(0, i) + key.slice(i + 1)
								: key.slice(0, i) +
									(key[i + 1] ?? '') +
									(key[i] ?? '') +
									key.slice(i + 2);
				const v = judge(name, changed);
				if (v.kind !== 'accept' || v.answer.id === id) return true;
				const hit = owner.get(normalise(changed).key);
				return hit !== undefined && answers[hit]?.id === v.answer.id;
			},
		),
		{ numRuns: 2000 },
	);
});
test('200 typos against 3,000 answers are judged in under two seconds', () => {
	const list = randomWords(3000);
	const m = createMatcher(
		compilePrompt({
			id: 'big',
			answers: list.map((w, i) => ({
				id: `w${i}`,
				label: w,
				bits: 1 + (i % 8),
			})),
		}).prompt,
	);
	const started = performance.now();
	for (let i = 0; i < 200; i++) m(`${list[i]}x`);
	const elapsed = performance.now() - started;
	assert.ok(elapsed < 2000);
});
