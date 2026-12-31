import { join } from 'node:path';
import { createMatcher } from '../../../src/core/match/judge.ts';
import { promptMatcher } from '../matcher.ts';
import { crowdCounts, type Packed } from '../pack.ts';
import { simResult } from '../rules.ts';
import { loadTree } from '../shape.ts';
import { simBrief } from '../simbrief.ts';
import { showProblem } from '../tree.ts';
import type { SimFile, Tree } from '../types.ts';
import {
	fail,
	findPrompt,
	isOut,
	locked,
	type Out,
	writeWhole,
} from './shared.ts';

const MOST = 80;
const LEAST = 300;

export type SimArgs =
	| { verb: 'judge'; prompt: string }
	| { verb: 'counts'; prompt: string }
	| { verb: 'brief'; prompt: string }
	| { verb: 'add'; prompt: string; file: string }
	| { verb: 'usage' };

export function simArgs(args: string[]): SimArgs {
	const [first, second, third, ...rest] = args;
	if (first === undefined || rest.length > 0) return { verb: 'usage' };
	if (args.includes('--counts')) {
		return second === '--counts' &&
			third === undefined &&
			first !== 'brief' &&
			first !== 'add'
			? { verb: 'counts', prompt: first }
			: { verb: 'usage' };
	}
	if (first === 'brief') {
		return second !== undefined && third === undefined
			? { verb: 'brief', prompt: second }
			: { verb: 'usage' };
	}
	if (first === 'add') {
		return second !== undefined && third !== undefined
			? { verb: 'add', prompt: second, file: third }
			: { verb: 'usage' };
	}
	return second === undefined
		? { verb: 'judge', prompt: first }
		: { verb: 'usage' };
}

export function simBriefOf(dir: string, id: string): Out {
	const { tree } = loadTree(dir);
	const prompt = findPrompt(tree, id);
	if (isOut(prompt)) return prompt;
	return { lines: simBrief(prompt).split('\n'), ok: true };
}

function simInputs(text: string): string[] | Out {
	let parsed: unknown;
	try {
		parsed = JSON.parse(text);
	} catch {
		return fail('the reply must be one JSON array of strings');
	}
	if (!Array.isArray(parsed)) {
		return fail('the reply must be one JSON array of strings');
	}
	if (parsed.length < LEAST) {
		return fail(
			`the reply must have at least ${LEAST} strings, it has ${parsed.length}`,
		);
	}
	const inputs: string[] = [];
	for (const [at, entry] of parsed.entries()) {
		if (typeof entry !== 'string') {
			return fail(`entry ${at + 1} is not a string`);
		}
		const trimmed = entry.trim();
		if (trimmed === '') return fail(`entry ${at + 1} is empty`);
		if (trimmed.length > MOST) {
			return fail(
				`entry ${at + 1} is ${trimmed.length} characters, at most ${MOST} are allowed`,
			);
		}
		inputs.push(trimmed);
	}
	return inputs;
}

export function simAdd(dir: string, id: string, text: string): Out {
	const inputs = simInputs(text);
	if (!Array.isArray(inputs)) return inputs;
	const found = findPrompt(loadTree(dir).tree, id);
	if (isOut(found)) return found;
	return locked(join(dir, `sim/${id}.json`), () => addLocked(dir, id, inputs));
}

function addLocked(dir: string, id: string, inputs: string[]): Out {
	const { tree, problems } = loadTree(dir);
	const file = `sim/${id}.json`;
	const unreadable = problems.filter(
		(p) =>
			p.file === file && !p.message.startsWith('not in the standard layout'),
	);
	if (unreadable.length > 0) return fail(...unreadable.map(showProblem));
	const old = tree.sims.find((s) => s.prompt === id)?.reviewed ?? {};
	const reviewed: Record<string, string> = {};
	let kept = 0;
	for (const input of new Set(inputs)) {
		if (!Object.hasOwn(old, input)) continue;
		Object.defineProperty(reviewed, input, {
			value: old[input],
			enumerable: true,
			writable: true,
			configurable: true,
		});
		kept += 1;
	}
	const dropped = Object.keys(old).length - kept;
	const built: SimFile = { prompt: id, inputs, reviewed };
	writeWhole(dir, file, built);
	return {
		lines: [
			`added ${inputs.length} inputs to ${file} (kept ${kept} reviews, dropped ${dropped})`,
		],
		ok: true,
	};
}

interface Judged {
	file: SimFile;
	packed: Packed;
	current: boolean;
	tree: Tree;
}

function judgedFor(dir: string, id: string): Judged | Out {
	const { tree } = loadTree(dir);
	const prompt = findPrompt(tree, id);
	if (isOut(prompt)) return prompt;
	const file = tree.sims.find((s) => s.prompt === id);
	if (file === undefined) return fail('no sim file');
	const built = promptMatcher(tree, prompt);
	if ('problems' in built) return fail(...built.problems);
	return { file, packed: built.packed, current: built.current, tree };
}

const STALE =
	'levels are missing or out of date: judged with level 1 for every answer (verdicts do not depend on levels)';

export function simCounts(dir: string, id: string): Out {
	const judged = judgedFor(dir, id);
	if ('lines' in judged) return judged;
	const { file, packed, current } = judged;
	const counts = crowdCounts(packed, file);
	const ordered = packed.match.answers
		.map((a) => ({ label: a.label, n: counts.get(a.id) ?? 0 }))
		.filter((c) => c.n > 0)
		.sort(
			(a, b) =>
				b.n - a.n || (a.label < b.label ? -1 : a.label > b.label ? 1 : 0),
		);
	const members = packed.match.answers.length;
	return {
		lines: [
			...(current ? [] : [STALE]),
			`typed, of ${file.inputs.length} inputs:`,
			...ordered.map((c) => `${String(c.n).padStart(4)}  ${c.label}`),
			`${ordered.length} answers typed at least once; ${members - ordered.length} of ${members} never typed`,
		],
		ok: true,
	};
}

export function sim(dir: string, id: string): Out {
	const judged = judgedFor(dir, id);
	if ('lines' in judged) return judged;
	const { file, packed, current } = judged;
	const judge = createMatcher(packed.match);
	const kinds = new Map<string, number>();
	for (const input of file.inputs) {
		const kind = judge(input).kind;
		kinds.set(kind, (kinds.get(kind) ?? 0) + 1);
	}
	const lines = current ? [] : [STALE];
	lines.push(...[...kinds].map(([kind, n]) => `${kind} ${n}`));
	const result = simResult(packed, file);
	for (const input of [...new Set(result.rejected)]) {
		lines.push(
			Object.hasOwn(file.reviewed, input)
				? `rejected: ${input} (reviewed: ${file.reviewed[input]})`
				: `rejected: ${input} (NOT REVIEWED)`,
		);
	}
	const few = result.inputs < 300;
	const attempts = result.rejected.length - result.noise;
	const many = attempts * 100 >= 3 * result.inputs;
	const loose = result.unreviewed.length > 0;
	if (few) lines.push(`needs at least 300 inputs, has ${result.inputs}`);
	if (many) {
		lines.push(
			`${attempts} of ${result.inputs} inputs are rejected attempts at an answer, which is 3% or more`,
		);
	}
	if (loose) {
		lines.push(`${result.unreviewed.length} rejected inputs are not reviewed`);
	}
	const noisy = result.noise * 100 > 10 * result.inputs;
	if (noisy) {
		lines.push(
			`${result.noise} of ${result.inputs} inputs are reviewed as noise, which is more than a tenth`,
		);
	}
	const ok = !few && !many && !loose && !noisy;
	if (ok) {
		lines.push(
			`coverage ok: ${result.inputs} inputs, ${result.rejected.length} rejected and reviewed, ${result.noise} of them noise`,
		);
	}
	return { lines, ok };
}
