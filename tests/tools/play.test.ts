import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { playScript, type ScriptStep } from '../../tools/play.ts';

const run = (round: string, script: string) =>
	spawnSync(
		process.execPath,
		['tools/play.ts', '--round', round, '--script', script],
		{ encoding: 'utf8' },
	);

test('the hard fixture round plays from a script, from the command line', () => {
	const r = run('hard', 'tests/fixtures/play/hard.json');
	assert.equal(r.status, 0, r.stderr);
	assert.deepEqual(r.stdout.trimEnd().split('\n'), [
		'Q1 Name a sorting algorithm',
		'= Sleep sort · 8 █',
		'stage 3',
		'Q2 Name a graph algorithm',
		"? Dijkstra's algorithm",
		"= Dijkstra's algorithm · 1 ▁",
		'Q3 Name a cryptographic hash function',
		'x ccrypt',
		'x sha257',
		'= miss ·',
		'Q4 Name a Unix command',
		'= touch · 3 ▃ (tuoch)',
		'Q5 Name a git subcommand',
		'? stash / stage',
		'= stage · 7 ▇',
		'Q6 Name a data structure',
		'= Rope · 8 █',
		'27/48 · 24-bit',
		'Rarebit #12 · Hard · 27/48',
		'█▁·▃▇█',
	]);
});
test('a known wrong answer, the time given back and the hint show in the standard round', async () => {
	const steps = JSON.parse(
		readFileSync('tests/fixtures/play/standard.json', 'utf8'),
	) as ScriptStep[];
	assert.deepEqual(await playScript({ round: 'standard', steps }), [
		'Q1 Name a programming language',
		'! HTML is a markup language, not a programming language. (+3000 ms)',
		'hint: J, 4 letters',
		'= Java · 1 ▁',
		'Q2 Name a Unix command',
	]);
});
test('a round name or script file it cannot use is an error, not a crash', () => {
	const dir = mkdtempSync(join(tmpdir(), 'play-'));
	try {
		const unknown = join(dir, 'unknown.json');
		const soon = join(dir, 'soon.json');
		writeFileSync(unknown, '[{"foo":1}]');
		writeFileSync(soon, '[{"wait":"soon"}]');
		for (const r of [
			run('easy', 'tests/fixtures/play/hard.json'),
			run('hard', 'no-such-file.json'),
			run('hard', unknown),
			run('hard', soon),
		]) {
			assert.equal(r.status, 1);
			assert.equal(r.stderr.trim().split('\n').length, 1);
		}
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});
test('a number typed after a choice has been settled is an answer, not a pick', () => {
	const r = spawnSync(
		process.execPath,
		['tools/play.ts', '--round', 'standard'],
		{ encoding: 'utf8', input: 'java and javascript\n1\n1\n' },
	);
	assert.equal(r.status, 0, r.stderr);
	const lines = r.stdout.split('\n');
	let at = -1;
	for (const want of [
		(l: string) => l === '? Java / JavaScript',
		(l: string) => l.startsWith('= Java ·'),
		(l: string) => l === 'Q2 Name a Unix command',
		(l: string) => l === 'x 1',
	]) {
		const found = lines.findIndex((l, i) => i > at && want(l));
		assert.ok(found > at, r.stdout);
		at = found;
	}
});
