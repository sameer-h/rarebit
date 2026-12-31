import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import type { TestPrompt } from '../../src/content/fixture.ts';
import {
	bundleLeaks,
	eggsOf,
	eggsToGuard,
	testLabels,
} from '../../tools/bundle.ts';
import { readyTree } from '../content/sample.ts';

const prompts = JSON.parse(
	readFileSync('tests/fixtures/match/prompts.json', 'utf8'),
) as Record<string, TestPrompt>;
const script = readFileSync('src/game/script.ts', 'utf8');

test('the labels to look for are the test answers of 8 characters or more', () => {
	const labels = testLabels(prompts);
	assert.ok(labels.includes('Whirlpool'));
	assert.ok(labels.includes('Heapsort'));
	assert.ok(labels.every((l) => l.length >= 8));
	assert.ok(!labels.includes('C'));
});

test('a bundle holding an answer the scripts do not type is reported, with its file', () => {
	const labels = testLabels(prompts);
	assert.deepEqual(
		bundleLeaks({ 'dist/assets/a.js': 'x="Whirlpool";' }, labels, script),
		['dist/assets/a.js holds the answer "Whirlpool"'],
	);
	assert.deepEqual(
		bundleLeaks({ 'dist/assets/a.js': 'x="Heapsort";' }, labels, script),
		[],
	);
	assert.deepEqual(
		bundleLeaks(
			{ 'dist/assets/a.js': 'x="C";' },
			['C'].filter((l) => l.length >= 8),
			script,
		),
		[],
	);
});

const LINE =
	'A joke language whose programs read like a taxi ride across a city.';

test('a bundle holding the label of a real Easter egg is reported, even when a script types it', () => {
	const bundles = { 'dist/assets/a.js': 'x="Natural merge sort";y="Taxi";' };
	const eggs = [
		{ label: 'Natural merge sort', line: null },
		{ label: 'Taxi', line: null },
	];
	assert.deepEqual(bundleLeaks(bundles, [], script, eggs), [
		'dist/assets/a.js holds the Easter egg "Natural merge sort"',
	]);
	assert.deepEqual(
		bundleLeaks(bundles, [], 'Natural merge sort', eggs.slice(0, 1)),
		['dist/assets/a.js holds the Easter egg "Natural merge sort"'],
	);
	assert.deepEqual(
		bundleLeaks({ 'dist/assets/a.js': 'x=1;' }, [], script, eggs),
		[],
	);
});

test('a bundle holding the line shown for an Easter egg is reported, even when its label is short', () => {
	const eggs = [{ label: 'Taxi', line: LINE }];
	assert.deepEqual(
		bundleLeaks({ 'dist/assets/a.js': `x="${LINE}";` }, [], script, eggs),
		['dist/assets/a.js holds the line about the Easter egg "Taxi"'],
	);
	assert.deepEqual(
		bundleLeaks({ 'dist/assets/a.js': 'x="Taxi";' }, [], script, eggs),
		[],
	);
});

test('a bundle holding an egg line as a minifier writes it in a string is reported', () => {
	const line =
		'Called "Zürich" by its authors; a language of 1960 for a quiet machine.';
	const eggs = [{ label: 'Taxi', line }];
	const escaped = JSON.stringify(line).slice(1, -1).replace(/ü/g, '\\u00fc');
	assert.ok(escaped.includes('\\"'));
	assert.deepEqual(
		bundleLeaks({ 'dist/assets/a.js': `x="${escaped}";` }, [], script, eggs),
		['dist/assets/a.js holds the line about the Easter egg "Taxi"'],
	);
	assert.deepEqual(
		bundleLeaks(
			{ 'dist/assets/a.js': `x="${JSON.stringify(line).slice(1, -1)}";` },
			[],
			script,
			eggs,
		),
		['dist/assets/a.js holds the line about the Easter egg "Taxi"'],
	);
});

test('the eggs to look for are the labels and lines of the eggs of ready prompts', () => {
	const tree = readyTree();
	const prompt = tree.prompts[0];
	assert.ok(prompt);
	assert.deepEqual(prompt.eggs, ['sort-an']);
	assert.deepEqual(eggsOf(tree), [
		{
			label: 'Sort AN',
			line: 'A made-up sort used only by the tests, number 39 in its list',
		},
	]);
	assert.deepEqual(eggsToGuard(tree), {
		eggs: eggsOf(tree),
		problems: [],
	});
	const draft = { ...tree, prompts: [{ ...prompt, status: 'draft' as const }] };
	assert.deepEqual(eggsToGuard(draft), { eggs: [], problems: [] });
});

test('the guard refuses to pass with nothing to look for when ready prompts have eggs', () => {
	const tree = readyTree();
	const prompt = tree.prompts[0];
	assert.ok(prompt);
	const lost = { ...tree, prompts: [{ ...prompt, eggs: ['no-such-egg'] }] };
	assert.deepEqual(eggsOf(lost), []);
	const { eggs, problems } = eggsToGuard(lost);
	assert.deepEqual(eggs, []);
	assert.equal(problems.length, 1);
	assert.match(problems[0] ?? '', /h-sorting-algorithm.*no-such-egg/);
});

test('ready prompts with no Easter eggs give the guard nothing to look for and no problem', () => {
	const tree = readyTree();
	const prompt = tree.prompts[0];
	assert.ok(prompt);
	const bare = { ...tree, prompts: [{ ...prompt, eggs: [] }] };
	assert.deepEqual(eggsToGuard(bare), { eggs: [], problems: [] });
});

const IMPORT =
	/(?:\bfrom\s*|\bimport\s*\(?\s*|@import\s+(?:url\()?\s*|\bnew\s+URL\s*\(\s*|\bfetch\s*\(\s*)(['"`])([^'"`]+)\1/g;

const GLOB = /\bimport\.meta\.glob\s*\(\s*(\[[^\]]*\]|(['"`])[^'"`]*\2)/g;

const QUOTED = /(['"`])([^'"`]+)\1/g;

const root = process.cwd();
const content = join(root, 'content');

function contentReferences(text: string, file: string): string[] {
	const found: string[] = [];
	const specs = [
		...[...text.matchAll(IMPORT)].map((m) => m[2]),
		...[...text.matchAll(GLOB)].flatMap((g) =>
			[...(g[1] ?? '').matchAll(QUOTED)].map((m) => m[2]),
		),
	];
	for (const spec of specs) {
		if (spec === undefined) continue;
		const target = spec.startsWith('.')
			? resolve(dirname(join(root, file)), spec)
			: spec.startsWith('/')
				? join(root, spec)
				: null;
		if (
			target !== null &&
			(target === content || target.startsWith(`${content}/`))
		)
			found.push(spec);
	}
	return found;
}

test('the import test sees every way a page can reach content/', () => {
	const at = 'src/ui/Page.tsx';
	const seen = (text: string) => contentReferences(text, at);
	assert.deepEqual(seen(`import x from '../../content/x.json';`), [
		'../../content/x.json',
	]);
	assert.deepEqual(
		seen(`const m = import.meta.glob('../../content/*.json');`),
		['../../content/*.json'],
	);
	assert.deepEqual(
		seen(`const m = import.meta.glob(['../../content/*.json']);`),
		['../../content/*.json'],
	);
	assert.deepEqual(
		seen(
			`const m = import.meta.glob(['./a/*.ts', '../../content/**', "../../content/x.json"]);`,
		),
		['../../content/**', '../../content/x.json'],
	);
	assert.deepEqual(seen('const r = await fetch(`/content/x.json`);'), [
		'/content/x.json',
	]);
	assert.deepEqual(seen('const m = await import(`../../content/x.json`);'), [
		'../../content/x.json',
	]);
	assert.deepEqual(
		seen(`const u = new URL('../../content/x.json', import.meta.url);`),
		['../../content/x.json'],
	);
	assert.deepEqual(seen(`const r = await fetch('/content/x.json');`), [
		'/content/x.json',
	]);
	assert.deepEqual(seen(`fetch('/d/2026-12-20/standard.play.bin')`), []);
	assert.deepEqual(seen(`import x from './x.json';`), []);
});

test('nothing under src/ or themes/ imports from content/', () => {
	const files = ['src', 'themes'].flatMap((dir) =>
		readdirSync(dir, { recursive: true, withFileTypes: true })
			.filter((e) => e.isFile() && /\.(tsx?|css|html)$/.test(e.name))
			.map((e) => join(e.parentPath, e.name)),
	);
	assert.ok(files.length > 50);
	const found = files.flatMap((file) =>
		contentReferences(readFileSync(file, 'utf8'), file).map(
			(spec) => `${file}: ${spec}`,
		),
	);
	assert.deepEqual(found, []);
});
