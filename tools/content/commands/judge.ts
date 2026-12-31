import { readFileSync } from 'node:fs';
import type { Verdict } from '../../../src/core/match/judge.ts';
import { promptMatcher } from '../matcher.ts';
import { pinnedPairs, pinnedResults } from '../pinned.ts';
import { loadTree } from '../shape.ts';
import type { Prompt } from '../types.ts';
import { fail, findPrompt, isOut, type Out } from './shared.ts';

function verdictLine(prompt: Prompt, input: string, verdict: Verdict): string {
	switch (verdict.kind) {
		case 'accept': {
			const { id, label, bits } = verdict.answer;
			const egg = prompt.eggs.includes(id) ? ' (Easter egg)' : '';
			return `${input} → ${label} (level ${bits})${egg}`;
		}
		case 'confirm':
			return `${input} → did you mean ${verdict.answer.label}?`;
		case 'ambiguous':
			return `${input} → choose: ${verdict.answers.map((a) => a.label).join(', ')}`;
		case 'invalid': {
			const hidden = verdict.duringPlay ? '' : ' (not shown to players)';
			return `${input} → known wrong answer: ${verdict.reason}${hidden}`;
		}
		case 'reject':
			return `${input} → not on the list`;
	}
}

function zeroLine(prompt: Prompt, input: string, verdict: Verdict): string {
	switch (verdict.kind) {
		case 'accept':
			return verdictLine(prompt, input, verdict);
		case 'confirm': {
			const { label, bits } = verdict.answer;
			return `${input} → ${label} (level ${bits}), counted when time runs out`;
		}
		case 'ambiguous':
		case 'invalid':
		case 'reject':
			return `${input} → no answer when time runs out`;
	}
}

export function judge(
	dir: string,
	id: string,
	inputs: string[],
	atZero = false,
): Out {
	const { tree } = loadTree(dir);
	const prompt = findPrompt(tree, id);
	if (isOut(prompt)) return prompt;
	const built = promptMatcher(tree, prompt);
	if ('problems' in built) return fail(...built.problems);
	const { matcher, current } = built;
	const lines = !current
		? ['levels are missing or out of date: every level below reads 1']
		: [];
	for (const input of inputs) {
		const verdict = matcher(input);
		lines.push(
			atZero
				? zeroLine(prompt, input, verdict)
				: verdictLine(prompt, input, verdict),
		);
	}
	return { lines, ok: true };
}

export function judgePinned(dir: string, id: string, file: string): Out {
	const { tree } = loadTree(dir);
	const prompt = findPrompt(tree, id);
	if (isOut(prompt)) return prompt;
	let text: string;
	try {
		text = readFileSync(file, 'utf8');
	} catch (error) {
		if ((error as { code?: string }).code !== 'ENOENT') throw error;
		return fail(`${file}: there is no such file`);
	}
	const { pairs, problems } = pinnedPairs(text);
	if (problems.length > 0) return fail(...problems.map((p) => `${file}: ${p}`));
	const results = pinnedResults(tree, prompt, pairs);
	if ('problems' in results) return fail(...results.problems);
	const lines = results.map((r) =>
		r.ok
			? `ok  ${r.input} → ${r.expected}`
			: `DIFFERS  ${r.input}: expected ${r.expected}, got ${r.got}`,
	);
	const differ = results.filter((r) => !r.ok).length;
	lines.push(
		differ === 0
			? `pinned ok: ${results.length} inputs`
			: `pinned: ${differ} of ${results.length} inputs differ`,
	);
	return { lines, ok: differ === 0 };
}
