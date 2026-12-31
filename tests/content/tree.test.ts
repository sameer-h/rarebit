import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import {
	listFiles,
	readFiles,
	showProblem,
	standard,
} from '../../tools/content/tree.ts';
import { sampleFiles } from './sample.ts';

test('the standard layout is tabs and a final newline', () => {
	assert.equal(standard({ a: [1, 2] }), '{\n\t"a": [\n\t\t1,\n\t\t2\n\t]\n}\n');
});

test('a file is known by its folder', () => {
	const { raw, problems } = readFiles(sampleFiles());
	assert.deepEqual(problems, []);
	assert.deepEqual(raw.map((r) => [r.file, r.kind, r.name, r.folder]).sort(), [
		[
			'prompts/hard/h-sorting-algorithm.json',
			'prompt',
			'h-sorting-algorithm',
			'hard',
		],
		['sets/sorts.json', 'set', 'sorts', ''],
		['sources.json', 'sources', '', ''],
	]);
});

test('a stray file, text that is not JSON and a file out of layout are each a problem', () => {
	const files = {
		...sampleFiles(),
		'notes/x.json': '{}\n',
		'sets/bad.json': '{',
		'sets/loose.json': '{"id":"loose"}',
	};
	const { raw, problems } = readFiles(files);
	assert.deepEqual(
		problems.map((p) => [p.file, p.message.split(':')[0]]).sort(),
		[
			['notes/x.json', 'not a content file'],
			['sets/bad.json', 'not JSON'],
			['sets/loose.json', 'not in the standard layout'],
		],
	);
	assert.ok(raw.some((r) => r.file === 'sets/loose.json'));
	assert.ok(!raw.some((r) => r.file === 'sets/bad.json'));
});

test('a file at the wrong depth is not a content file', () => {
	const files = {
		'sets/deep/x.json': '{}\n',
		'prompts/x.json': '{}\n',
		'prompts/hard/deep/x.json': '{}\n',
		'sub/sources.json': '[]\n',
	};
	const { raw, problems } = readFiles(files);
	assert.deepEqual(raw, []);
	assert.deepEqual(
		problems.map((p) => p.message),
		Array(4).fill('not a content file'),
	);
});

test('a folder named after a property every object has is not a known kind', () => {
	const files = {
		'constructor/x.json': '{}\n',
		'toString/x.json': '{}\n',
		'__proto__/x.json': '{}\n',
	};
	const { raw, problems } = readFiles(files);
	assert.deepEqual(raw, []);
	assert.deepEqual(
		problems.map((p) => p.message),
		Array(3).fill('not a content file'),
	);
});

test('a problem reads as file, place and message', () => {
	assert.equal(
		showProblem({ file: 'a.json', at: 'x[0]', message: 'missing' }),
		'a.json: x[0]: missing',
	);
	assert.equal(
		showProblem({ file: 'a.json', at: '', message: 'missing' }),
		'a.json: missing',
	);
});

test('cache and work folders are not content, and a missing folder is empty', () => {
	assert.deepEqual(listFiles('tests/content/no-such-folder'), {});
});

test('listFiles reads json under the folder and skips cache and work', () => {
	const dir = mkdtempSync(join(tmpdir(), 'content-'));
	try {
		for (const file of [
			'sources.json',
			'sets/a.json',
			'cache/x.json',
			'work/y.json',
			'sets/notes.txt',
		]) {
			mkdirSync(join(dir, file, '..'), { recursive: true });
			writeFileSync(join(dir, file), '[]\n');
		}
		assert.deepEqual(Object.keys(listFiles(dir)), [
			'sets/a.json',
			'sources.json',
		]);
	} finally {
		rmSync(dir, { recursive: true });
	}
});

test('the layout problem names the file to rewrite, from the folder it was read from', async () => {
	const { problems } = readFiles({ 'sets/loose.json': '{"id":"loose"}' });
	assert.equal(
		problems[0]?.message,
		'not in the standard layout: run node tools/content/fmt.ts content/sets/loose.json',
	);
	const other = readFiles({ 'sets/loose.json': '{"id":"loose"}' }, 'elsewhere');
	assert.equal(
		other.problems[0]?.message,
		'not in the standard layout: run node tools/content/fmt.ts elsewhere/sets/loose.json',
	);
});
