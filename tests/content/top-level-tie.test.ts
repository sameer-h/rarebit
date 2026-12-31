import assert from 'node:assert/strict';
import { test } from 'node:test';
import { levels, levelsList } from '../../tools/content/commands.ts';
import { membersOf } from '../../tools/content/pack.ts';
import { checkContent } from '../../tools/content/rules.ts';
import { showProblem } from '../../tools/content/tree.ts';
import { inFolder, read } from './disk.ts';
import { edit, readyFiles, readyTree } from './sample.ts';

const HARD = 'prompts/hard/h-sorting-algorithm.json';
const PROMPT = 'h-sorting-algorithm';

const without = (files: Record<string, string>, ...names: string[]) =>
	Object.fromEntries(Object.entries(files).filter(([n]) => !names.includes(n)));

function memberIds(): string[] {
	const tree = readyTree();
	const prompt = tree.prompts[0];
	assert.ok(prompt);
	return membersOf(tree, prompt).map((m) => m.id);
}

function tiedAtEnd(count: number): Record<string, string> {
	const ids = memberIds().slice(-count);
	const [first] = ids;
	assert.ok(first);
	return edit(
		edit(
			without(readyFiles(), `rarity/${PROMPT}.json`),
			'signals/sorts.json',
			(signals) => {
				for (const id of ids)
					signals.entities[id] = { ...signals.entities[first] };
			},
		),
		`panel/${PROMPT}.json`,
		(panel) => {
			for (const run of panel.runs)
				for (const id of ids) run.familiarity[id] = run.familiarity[first];
		},
	);
}

function untied(): Record<string, string> {
	return without(readyFiles(), `rarity/${PROMPT}.json`);
}

function autoLevels(dir: string): Map<string, number> {
	const rows = JSON.parse(read(dir, `rarity/${PROMPT}.json`) ?? '').answers as {
		id: string;
		auto: number;
	}[];
	return new Map(rows.map((r) => [r.id, r.auto]));
}

function emptyLevels(dir: string): string[] {
	return checkContent(dir)
		.map(showProblem)
		.filter((m) => /no answer on level/.test(m));
}

const NOTE = (k: number, level: number) =>
	`no answer on level 7: the ${k} rarest answers are tied on level ${level}`;

test('a list whose last five answers are tied on level 6 may leave level 7 empty, and levels says so', async () => {
	await inFolder(tiedAtEnd(5), (dir) => {
		const out = levels(dir, PROMPT);
		assert.equal(out.ok, true, out.lines.join(' | '));
		const at = autoLevels(dir);
		const tied = memberIds().slice(-5);
		assert.deepEqual(
			tied.map((id) => at.get(id)),
			[6, 6, 6, 6, 6],
		);
		assert.ok(
			out.lines.includes('level 7: 0 answers, 0% of players (target 2%)'),
		);
		const tiedLine = out.lines.findIndex((l) =>
			l.startsWith('tied on level 6:'),
		);
		assert.equal(out.lines[tiedLine + 1], NOTE(5, 6));
		assert.deepEqual(emptyLevels(dir), []);
		assert.deepEqual(checkContent(dir).map(showProblem), []);
	});
});

test('levels --list prints the same line after its level lines', async () => {
	await inFolder(tiedAtEnd(5), (dir) => {
		assert.equal(levels(dir, PROMPT).ok, true);
		const lines = levelsList(dir, PROMPT).lines;
		assert.ok(lines[6]?.startsWith('level 7 (0):'));
		assert.equal(lines[7], NOTE(5, 6));
		assert.ok(lines[8]?.startsWith('eggs:'));
	});
});

test('the same list with level 4 empty as well still has no answer on level 4', async () => {
	const base = tiedAtEnd(5);
	const fours = await inFolder(base, (dir) => {
		levels(dir, PROMPT);
		return [...autoLevels(dir)].filter(([, l]) => l === 4).map(([id]) => id);
	});
	assert.ok(fours.length > 0);
	const files = edit(base, HARD, (p) => {
		p.overrides = fours.map((id) => ({ id, level: 3, reason: 'x' }));
	});
	await inFolder(files, (dir) => {
		const out = levels(dir, PROMPT);
		assert.equal(out.ok, true, out.lines.join(' | '));
		assert.equal(out.lines.includes(NOTE(5, 6)), true);
		const found = emptyLevels(dir).map((m) => m.replace(/^.*: /, ''));
		assert.deepEqual(found, ['no answer on level 4']);
	});
});

test('a list with level 7 empty and no tie at the end still has no answer on level 7', async () => {
	await inFolder(untied(), (dir) => {
		levels(dir, PROMPT);
		const sevens = [...autoLevels(dir)]
			.filter(([, l]) => l === 7)
			.map(([id]) => id);
		assert.ok(sevens.length > 0);
		const moved = edit(untied(), HARD, (p) => {
			p.eggs = [memberIds().find((id) => autoLevels(dir).get(id) === 6) ?? ''];
			p.overrides = sevens.map((id) => ({ id, level: 6, reason: 'x' }));
		});
		return inFolder(moved, (again) => {
			const out = levels(again, PROMPT);
			assert.ok(!out.lines.some((l) => l.startsWith('no answer on level 7')));
			assert.deepEqual(
				emptyLevels(again).map((m) => m.replace(/^.*: /, '')),
				['no answer on level 7'],
			);
		});
	});
});

test('a list whose rarest answers are tied on level 5 may leave levels 6 and 7 empty, and levels says so', async () => {
	await inFolder(tiedAtEnd(8), (dir) => {
		const out = levels(dir, PROMPT);
		assert.equal(out.ok, true, out.lines.join(' | '));
		const tied = memberIds().slice(-8);
		assert.ok(tied.every((id) => autoLevels(dir).get(id) === 5));
		assert.ok(
			out.lines.includes(
				'no answer on levels 6 and 7: the 8 rarest answers are tied on level 5',
			),
		);
		assert.deepEqual(emptyLevels(dir), []);
	});
});
