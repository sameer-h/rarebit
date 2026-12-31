import { createMatcher } from '../../src/core/match/judge.ts';
import { filesOf, membersOf, type Packed } from './pack.ts';
import { dayProblems } from './rules/days.ts';
import {
	currentLevels,
	helpProblems,
	levelProblems,
	markProblems,
	packProblems,
	reasonProblems,
} from './rules/levels.ts';
import { nameIndex } from './rules/names.ts';
import {
	countryProblems,
	lineKindProblems,
	linksProblems,
	panelOnlyProblems,
	referenceProblems,
	sizeProblems,
	wrongAnswerProblems,
} from './rules/prompts.ts';
import { promptRunProblems, setRunProblems } from './rules/runs.ts';
import { type Found, setProblems } from './rules/sets.ts';
import { loadTree } from './shape.ts';
import type { Problem } from './tree.ts';
import type { AnswerSet, Prompt, SimFile, Tree } from './types.ts';

const byId = (a: { id: string }, b: { id: string }) =>
	a.id < b.id ? -1 : a.id > b.id ? 1 : 0;

const NOT_AN_END = new Set([
	'U.S.',
	'St.',
	'Dr.',
	'Inc.',
	'vs.',
	'e.g.',
	'i.e.',
	'Yahoo!',
]);

function twoSentences(text: string): boolean {
	for (const stop of text.matchAll(/[.!?](?= \p{Lu})/gu)) {
		const end = stop.index + 1;
		const word = text.slice(text.lastIndexOf(' ', end - 1) + 1, end);
		if (/^\p{Lu}\.$/u.test(word) || NOT_AN_END.has(word)) continue;
		return true;
	}
	return false;
}

export function lineProblems(text: string, names: string[]): string[] {
	const found: string[] = [];
	const size = Array.from(text).length;
	if (size < 40 || size > 140) found.push('40 to 140 characters');
	if (/[\r\n]/.test(text)) found.push('one line');
	if (text !== text.trim()) found.push('space at an end');
	if (text.endsWith('.')) found.push('ends with a full stop');
	if (twoSentences(text)) found.push('more than one sentence');
	const lower = text.toLowerCase();
	for (const name of names) {
		const verb = [' is ', ' was ', ' are ', ' were '].find((v) =>
			lower.startsWith(name.toLowerCase() + v),
		);
		if (verb !== undefined) {
			found.push(`opens "${name} ${verb.trim()}"`);
			break;
		}
	}
	return found;
}

export function simResult(
	packed: Packed,
	sim: SimFile,
): {
	inputs: number;
	rejected: string[];
	unreviewed: string[];
	noise: number;
} {
	const judge = createMatcher(packed.match);
	const rejected = sim.inputs.filter((i) => judge(i).kind === 'reject');
	const unreviewed = [...new Set(rejected)].filter(
		(i) => !Object.hasOwn(sim.reviewed, i),
	);
	const noise = rejected.filter(
		(i) =>
			Object.hasOwn(sim.reviewed, i) && sim.reviewed[i]?.startsWith('noise:'),
	).length;
	return { inputs: sim.inputs.length, rejected, unreviewed, noise };
}

function lineRule(set: AnswerSet): Found[] {
	const found: Found[] = [];
	set.entities.forEach((entity, i) => {
		for (const kind of ['standard', 'hard'] as const) {
			const text = entity.explain[kind];
			if (text === undefined) continue;
			for (const message of lineProblems(text, [
				entity.label,
				...entity.aliases,
			])) {
				found.push({ at: `entities[${i}].explain.${kind}`, message });
			}
		}
	});
	return found;
}

function shownRule(prompt: Prompt): Found[] {
	const found: Found[] = [];
	for (const [id, words] of Object.entries(prompt.shown)) {
		if (words.line === undefined) continue;
		for (const message of lineProblems(words.line, [words.label ?? ''])) {
			found.push({ at: `shown.${id}.line`, message });
		}
	}
	return found;
}

function simRule(tree: Tree, prompt: Prompt, packed: Packed | null): Found[] {
	const sim = tree.sims.find((s) => s.prompt === prompt.id);
	if (sim === undefined) return [{ at: '', message: 'no sim file' }];
	const found: Found[] = [];
	if (sim.inputs.length < 300) {
		found.push({
			at: 'inputs',
			message: `${sim.inputs.length} simulated inputs, at least 300 are needed`,
		});
	}
	if (packed === null) return found;
	const result = simResult(packed, sim);
	const attempts = result.rejected.length - result.noise;
	if (result.inputs > 0 && attempts * 100 >= 3 * result.inputs) {
		found.push({
			at: 'inputs',
			message: `${attempts} of ${result.inputs} simulated inputs are rejected attempts at an answer (${Math.round((100 * attempts) / result.inputs)}%), fewer than 3% are allowed`,
		});
	}
	if (result.noise * 100 > 10 * result.inputs) {
		found.push({
			at: 'inputs',
			message: `${result.noise} of ${result.inputs} simulated inputs are reviewed as noise; at most a tenth may be`,
		});
	}
	for (const input of result.unreviewed) {
		found.push({
			at: 'inputs',
			message: `"${input}" is rejected and not reviewed`,
		});
	}
	return found;
}

function promptRules(tree: Tree, prompt: Prompt): Found[] {
	const found = [
		...referenceProblems(tree, prompt),
		...shownRule(prompt),
		...panelOnlyProblems(tree, prompt),
		...lineKindProblems(tree, prompt),
		...promptRunProblems(prompt),
	];
	const ready = prompt.status === 'ready';
	if (
		(!ready && prompt.status !== 'draft') ||
		!tree.sets.some((s) => s.id === prompt.set)
	) {
		return found;
	}
	found.push(...linksProblems(tree, prompt));
	if (ready) found.push(...sizeProblems(tree, prompt));
	const levels = currentLevels(tree, prompt);
	if (ready) found.push(...levels.found);
	const rows = levels.rows;
	const packing = packProblems(tree, prompt, rows);
	found.push(...packing.found);
	if (!ready) return found;
	if (rows !== null) {
		found.push(...levelProblems(tree, prompt, rows));
		if (packing.packed !== null) {
			const index = nameIndex(tree, prompt, packing.packed, rows);
			found.push(...reasonProblems(prompt, index));
			found.push(...helpProblems(prompt, index));
		}
	}
	found.push(...wrongAnswerProblems(tree, prompt));
	found.push(...simRule(tree, prompt, packing.packed));
	if (rows !== null) found.push(...markProblems(tree, prompt, rows));
	found.push(...countryProblems(tree, prompt));
	return found;
}

export function checkTree(tree: Tree, only?: string[]): Problem[] {
	const out: Problem[] = [];
	const file = (name: string, found: Found[]) => {
		for (const f of found) out.push({ file: name, ...f });
	};
	for (const set of [...tree.sets].sort(byId)) {
		file(`sets/${set.id}.json`, [
			...setProblems(tree, set),
			...lineRule(set),
			...setRunProblems(set),
		]);
	}
	for (const prompt of [...tree.prompts].sort(byId)) {
		if (only !== undefined && !touches(tree, prompt, only)) continue;
		file(
			`prompts/${prompt.round}/${prompt.id}.json`,
			promptRules(tree, prompt),
		);
	}
	file('days.json', dayProblems(tree));
	return out;
}

export function checkLoaded(
	dir: string,
	only?: string[],
): { tree: Tree; problems: Problem[] } {
	const { tree, problems } = loadTree(dir);
	return { tree, problems: [...problems, ...checkTree(tree, only)] };
}

export function checkContent(dir: string): Problem[] {
	return checkLoaded(dir).problems;
}

const escaped = (name: string): string =>
	name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function namesOf(file: string): string[] {
	const parts = file === '' ? [] : file.split('/');
	const last = parts.at(-1);
	if (last !== undefined) parts.push(last.replace(/\.json$/, ''));
	return parts;
}

function showsOwnOf(tree: Tree, prompt: Prompt, names: string[]): boolean {
	if (prompt.status !== 'ready') return false;
	const owned = new Set(
		tree.sets
			.filter((s) => s.id !== prompt.set && names.includes(s.id))
			.flatMap((s) => s.entities.map((e) => e.id)),
	);
	return owned.size > 0 && membersOf(tree, prompt).some((m) => owned.has(m.id));
}

export function touches(tree: Tree, prompt: Prompt, names: string[]): boolean {
	return (
		filesOf(prompt).some((file) =>
			namesOf(file).some((part) => names.includes(part)),
		) || showsOwnOf(tree, prompt, names)
	);
}

export function reachedFiles(tree: Tree, names: string[]): Set<string> {
	return new Set(
		tree.prompts
			.filter((p) => touches(tree, p, names))
			.map((p) => `prompts/${p.round}/${p.id}.json`),
	);
}

export function onlyFor(
	problems: Problem[],
	names: string[],
	reached: Set<string> = new Set(),
): Problem[] {
	const words = names.map(
		(n) => new RegExp(`(?<![\\w-])${escaped(n)}(?![\\w-])`),
	);
	return problems.filter((p) => {
		const parts = namesOf(p.file);
		return (
			reached.has(p.file) ||
			names.some(
				(name, i) =>
					parts.includes(name) || (words[i]?.test(p.message) ?? false),
			)
		);
	});
}
