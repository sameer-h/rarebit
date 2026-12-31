import type { Verdict } from '../../src/core/match/judge.ts';
import { promptMatcher } from './matcher.ts';
import type { Prompt, Tree } from './types.ts';

const WORD = /^(?:(?:accept|ask) \S+|choice|wrong|no)$/;

export const PINNED_SHAPE =
	'the file must be a list of [input, expected] pairs, expected being accept <id>, ask <id>, choice, wrong or no';

export function wordOf(verdict: Verdict): string {
	switch (verdict.kind) {
		case 'accept':
			return `accept ${verdict.answer.id}`;
		case 'confirm':
			return `ask ${verdict.answer.id}`;
		case 'ambiguous':
			return 'choice';
		case 'invalid':
			return 'wrong';
		case 'reject':
			return 'no';
	}
}

export function pinnedPairs(text: string): {
	pairs: [string, string][];
	problems: string[];
} {
	let value: unknown;
	try {
		value = JSON.parse(text);
	} catch {
		return { pairs: [], problems: ['the file is not valid JSON'] };
	}
	const shape = { pairs: [], problems: [PINNED_SHAPE] };
	if (!Array.isArray(value)) return shape;
	const pairs: [string, string][] = [];
	for (const entry of value) {
		if (!Array.isArray(entry) || entry.length !== 2) return shape;
		const [input, expected] = entry;
		if (typeof input !== 'string' || input.trim() === '') return shape;
		if (typeof expected !== 'string' || !WORD.test(expected)) return shape;
		pairs.push([input, expected]);
	}
	return { pairs, problems: [] };
}

export function pinnedResults(
	tree: Tree,
	prompt: Prompt,
	pairs: [string, string][],
):
	| { input: string; expected: string; got: string; ok: boolean }[]
	| { problems: string[] } {
	const built = promptMatcher(tree, prompt);
	if ('problems' in built) return built;
	const { matcher } = built;
	return pairs.map(([input, expected]) => {
		const got = wordOf(matcher(input));
		return { input, expected, got, ok: got === expected };
	});
}
