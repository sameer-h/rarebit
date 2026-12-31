import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
	type CompiledPrompt,
	CompileError,
	compilePrompt,
	type PromptSource,
} from '../../../src/core/match/compile.ts';
import { randomWords } from './helpers.ts';

const prompts: Record<string, { text: string; match: PromptSource }> =
	JSON.parse(readFileSync('tests/fixtures/match/prompts.json', 'utf8'));

const src = (over: Partial<PromptSource> = {}): PromptSource => ({
	id: 't',
	answers: [
		{ id: 'quicksort', label: 'Quicksort', bits: 1 },
		{ id: 'merge-sort', label: 'Merge sort', bits: 2 },
		{ id: 'dijkstra', label: "Dijkstra's algorithm", bits: 3 },
	],
	affixes: ['sort', 'algorithm'],
	...over,
});
const of = (list: [string, number][], p: CompiledPrompt, id: string) =>
	list
		.filter(([, i]) => p.answers[i]?.id === id)
		.map(([k]) => k)
		.toSorted();

test('labels and aliases become authored keys, and a possessive gives both forms', () => {
	const { prompt } = compilePrompt(src());
	assert.deepEqual(of(prompt.keys, prompt, 'dijkstra'), [
		'dijkstraalgorithm',
		'dijkstrasalgorithm',
	]);
	assert.deepEqual(of(prompt.keys, prompt, 'merge-sort'), ['mergesort']);
});
test('affixes come off either end, and off the end of the last word, when 3 characters remain', () => {
	const { prompt } = compilePrompt(
		src({
			answers: [
				...src().answers,
				{ id: 'timsort', label: 'Timsort', bits: 5 },
				{ id: 'go', label: 'Go sort', bits: 6 },
				{ id: 'network', label: 'Sorting network', bits: 7 },
				{ id: 'heapsort', label: 'Heapsort algorithm', bits: 4 },
			],
		}),
	);
	const generated = (id: string) => of(prompt.generated, prompt, id);
	assert.deepEqual(generated('quicksort'), ['quick']);
	assert.deepEqual(generated('merge-sort'), ['merge']);
	assert.deepEqual(generated('dijkstra'), ['dijkstra', 'dijkstras']);
	assert.deepEqual(generated('timsort'), ['tim']);
	assert.deepEqual(generated('go'), []);
	assert.deepEqual(generated('network'), []);
	assert.deepEqual(generated('heapsort'), ['heap', 'heapsort']);
	assert.deepEqual(
		prompt.forms.map(([i, f]) => [prompt.answers[i]?.id, f]),
		[
			['quicksort', ['quicksort']],
			['merge-sort', ['merge']],
			['dijkstra', ['dijkstras']],
			['dijkstra', ['dijkstra']],
			['timsort', ['timsort']],
			['go', ['go']],
			['network', ['sorting', 'network']],
			['heapsort', ['heapsort']],
		],
	);
});
test('a prompt with problems does not compile, and every problem is listed', () => {
	assert.throws(
		() =>
			compilePrompt(
				src({
					answers: [
						{ id: 'a', label: 'Quick sort', bits: 1 },
						{ id: 'b', label: 'quicksort', bits: 2 },
						{ id: 'c', label: '!!!', bits: 9 },
					],
				}),
			),
		(e: unknown) =>
			e instanceof CompileError &&
			e.problems.length === 3 &&
			e.problems.some((p) => p.includes('quicksort')),
	);
	assert.throws(() => compilePrompt(src({ answers: [] })), CompileError);
	assert.throws(
		() =>
			compilePrompt(
				src({
					answers: [
						...src().answers,
						{ id: 'quicksort', label: 'Quick', bits: 1 },
					],
				}),
			),
		CompileError,
	);
});
test('a generated key that would clash is dropped and reported', () => {
	const { prompt, report } = compilePrompt(
		src({
			answers: [
				{ id: 'merge-sort', label: 'Merge sort', bits: 2 },
				{ id: 'merge', label: 'Merge', bits: 4 },
				{ id: 'bubble-sort', label: 'Bubble sort', bits: 1 },
				{ id: 'bubble-algorithm', label: 'Bubble algorithm', bits: 6 },
			],
		}),
	);
	assert.deepEqual(prompt.generated, []);
	assert.deepEqual(report.dropped, [
		{
			key: 'merge',
			answers: ['merge-sort', 'merge'],
			why: 'equals an authored key',
		},
		{
			key: 'bubble',
			answers: ['bubble-sort', 'bubble-algorithm'],
			why: 'generated for two answers',
		},
	]);
});
test('known wrong forms and blocked terms share the key space with answers', () => {
	assert.throws(
		() =>
			compilePrompt(
				src({ invalid: [{ id: 'x', forms: ['Quick sort'], reason: 'r' }] }),
			),
		CompileError,
	);
	assert.throws(
		() => compilePrompt(src({ blocked: ['merge sort'] })),
		CompileError,
	);
	const { prompt, report } = compilePrompt(
		src({
			blocked: ['quick'],
			invalid: [
				{ id: 'm', forms: ['Merge'], reason: 'Merging is a step, not a sort.' },
			],
		}),
	);
	assert.deepEqual(prompt.generated.map(([k]) => k).toSorted(), [
		'dijkstra',
		'dijkstras',
	]);
	assert.deepEqual(prompt.invalid, [
		{ id: 'm', reason: 'Merging is a step, not a sort.', duringPlay: true },
	]);
	assert.deepEqual(prompt.blocked, ['quick']);
	assert.deepEqual(report.dropped.map((d) => [d.key, d.why]).toSorted(), [
		['merge', 'equals a known wrong form'],
		['quick', 'equals a blocked term'],
	]);
});
test('the report lists keys of different answers one edit apart, unless their digits differ', () => {
	const { report } = compilePrompt({
		id: 'h',
		answers: [
			{ id: 'bcrypt', label: 'bcrypt', bits: 3 },
			{ id: 'scrypt', label: 'scrypt', bits: 5 },
			{ id: 'sha-1', label: 'SHA-1', bits: 1 },
			{ id: 'sha-3', label: 'SHA-3', bits: 3 },
			{ id: 'ls', label: 'ls', bits: 1 },
			{ id: 'ps', label: 'ps', bits: 2 },
		],
	});
	assert.deepEqual(report.near, [
		{ a: 'bcrypt', b: 'scrypt', keys: ['bcrypt', 'scrypt'] },
		{ a: 'ls', b: 'ps', keys: ['ls', 'ps'] },
	]);
});
test('a compiled prompt is plain JSON and keeps what the matcher needs', () => {
	const { prompt } = compilePrompt(
		src({
			typos: false,
			answers: [
				...src().answers,
				{ id: 'e', label: 'Exact', bits: 8, exact: true },
			],
		}),
	);
	assert.deepEqual(JSON.parse(JSON.stringify(prompt)), prompt);
	assert.equal(prompt.v, 1);
	assert.equal(prompt.typos, false);
	assert.deepEqual(prompt.answers.at(-1), {
		id: 'e',
		label: 'Exact',
		bits: 8,
		exact: true,
	});
	assert.deepEqual(prompt.answers[0], {
		id: 'quicksort',
		label: 'Quicksort',
		bits: 1,
	});
	assert.deepEqual(prompt.affixes.toSorted(), ['algorithm', 'sort']);
});
test('every fixture prompt compiles', () => {
	for (const [name, p] of Object.entries(prompts))
		assert.doesNotThrow(() => compilePrompt(p.match), name);
});
test('a list of 3,000 answers compiles in a few seconds', () => {
	const words = randomWords(3000);
	const started = performance.now();
	compilePrompt({
		id: 'big',
		answers: words.map((w, i) => ({
			id: `w${i}`,
			label: w,
			bits: 1 + (i % 8),
		})),
	});
	const elapsed = performance.now() - started;
	assert.ok(elapsed < 5000);
});
test('near keys are found whichever of the two comes first, and when one of them is generated', () => {
	const long = { id: 'long', label: 'abcd', bits: 1 };
	const short = { id: 'short', label: 'abc', bits: 2 };
	assert.deepEqual(
		compilePrompt({ id: 'n', answers: [long, short] }).report.near,
		[{ a: 'long', b: 'short', keys: ['abcd', 'abc'] }],
	);
	assert.deepEqual(
		compilePrompt({ id: 'n', answers: [short, long] }).report.near,
		[{ a: 'short', b: 'long', keys: ['abc', 'abcd'] }],
	);
	const { prompt, report } = compilePrompt({
		id: 'g',
		affixes: ['sort'],
		answers: [
			{ id: 'other', label: 'quic', bits: 1 },
			{ id: 'q', label: 'Quicksort', bits: 2 },
		],
	});
	assert.deepEqual(prompt.generated, [['quick', 1]]);
	assert.deepEqual(report.near, [
		{ a: 'other', b: 'q', keys: ['quic', 'quick'] },
	]);
});
