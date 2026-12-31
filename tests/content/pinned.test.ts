import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
	PINNED_SHAPE,
	pinnedPairs,
	pinnedResults,
} from '../../tools/content/pinned.ts';
import { loadTree } from '../../tools/content/shape.ts';
import type { Tree } from '../../tools/content/types.ts';
import { readyTree } from './sample.ts';

const DIR = 'tests/content/pinned';
const LEAST = 8;

export function pinnedProblems(
	tree: Tree,
	files: Map<string, unknown>,
): string[] {
	const found: string[] = [];
	for (const [id, value] of files) {
		const prompt = tree.prompts.find((p) => p.id === id);
		if (prompt === undefined) {
			found.push(`${id}: there is no such prompt`);
			continue;
		}
		const { pairs, problems } = pinnedPairs(JSON.stringify(value));
		if (problems.length > 0) {
			found.push(`${id}: ${PINNED_SHAPE}`);
			continue;
		}
		if (prompt.status !== 'ready') continue;
		if (pairs.length < LEAST) {
			found.push(`${id}: ${pairs.length} pairs, at least ${LEAST} are needed`);
		}
		const results = pinnedResults(tree, prompt, pairs);
		if ('problems' in results) {
			for (const message of results.problems) found.push(`${id}: ${message}`);
			continue;
		}
		for (const { input, expected, got, ok } of results) {
			if (!ok) found.push(`${id}: "${input}" is ${got}, pinned as ${expected}`);
		}
	}
	for (const prompt of tree.prompts) {
		if (prompt.status === 'ready' && !files.has(prompt.id)) {
			found.push(`${prompt.id}: a ready prompt needs a pinned file`);
		}
	}
	return found;
}

function readPinned(): Map<string, unknown> {
	const files = new Map<string, unknown>();
	for (const name of readdirSync(DIR).sort()) {
		if (!name.endsWith('.json')) continue;
		files.set(
			name.slice(0, -'.json'.length),
			JSON.parse(readFileSync(`${DIR}/${name}`, 'utf8')),
		);
	}
	return files;
}

test('every pinned input of the real prompts gets what it is pinned to', () => {
	const { tree } = loadTree('content');
	assert.deepEqual(pinnedProblems(tree, readPinned()), []);
});

const SORTS = [
	'Sort B',
	'Sort C',
	'Sort D',
	'Sort E',
	'Sort F',
	'Sort G',
	'Sort H',
	'Sort I',
];

function pinnedSample(): Map<string, unknown> {
	return new Map([
		[
			'h-sorting-algorithm',
			SORTS.map((s) => [s, `accept sort-${s.slice(5).toLowerCase()}`]),
		],
	]);
}

test('the pinned test holds a sample that matches, and says what differs', () => {
	const tree = readyTree();
	assert.deepEqual(pinnedProblems(tree, pinnedSample()), []);
	const changed = pinnedSample();
	changed.set('h-sorting-algorithm', [
		...SORTS.slice(1).map((s) => [
			s,
			`accept sort-${s.slice(5).toLowerCase()}`,
		]),
		['Sort B', 'no'],
		['idk', 'no'],
		['Wrong 1', 'wrong'],
		['Wrong 2', 'accept sort-b'],
	]);
	assert.deepEqual(pinnedProblems(tree, changed), [
		'h-sorting-algorithm: "Sort B" is accept sort-b, pinned as no',
		'h-sorting-algorithm: "Wrong 2" is wrong, pinned as accept sort-b',
	]);
});

test('a ready prompt with no file or too few pairs fails, a file for no prompt fails', () => {
	const tree = readyTree();
	assert.deepEqual(pinnedProblems(tree, new Map()), [
		'h-sorting-algorithm: a ready prompt needs a pinned file',
	]);
	assert.deepEqual(
		pinnedProblems(
			tree,
			new Map([['h-sorting-algorithm', [['Sort B', 'accept sort-b']]]]),
		),
		['h-sorting-algorithm: 1 pairs, at least 8 are needed'],
	);
	const extra = pinnedSample();
	extra.set('h-nonesuch', []);
	assert.deepEqual(pinnedProblems(tree, extra), [
		'h-nonesuch: there is no such prompt',
	]);
});

test('a draft file is read for its shape only', () => {
	const tree = readyTree();
	const [prompt] = tree.prompts;
	assert.ok(prompt);
	prompt.status = 'draft';
	assert.deepEqual(
		pinnedProblems(
			tree,
			new Map([['h-sorting-algorithm', [['anything', 'no']]]]),
		),
		[],
	);
	for (const bad of [
		{},
		[['x']],
		[['x', 'maybe']],
		[[1, 'no']],
		[['x', 'accept']],
	]) {
		assert.equal(
			pinnedProblems(tree, new Map([['h-sorting-algorithm', bad]])).length,
			1,
			JSON.stringify(bad),
		);
	}
});
