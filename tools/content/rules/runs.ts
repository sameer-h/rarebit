import {
	HYPHEN_JOIN_LIMIT,
	longestUnbreakableRun,
} from '../../../src/ui/text.ts';
import type { AnswerSet, Prompt } from '../types.ts';
import type { Found } from './sets.ts';

export const RUN_LIMIT = 24;

function runProblem(id: string, at: string, text: string): Found[] {
	const run = longestUnbreakableRun(text);
	if (Array.from(run).length <= RUN_LIMIT) return [];
	return [
		{
			at,
			message: `${id}: "${run}" is ${Array.from(run).length} characters with no place to break, at most ${RUN_LIMIT} fit a phone (hyphen-joined words over ${HYPHEN_JOIN_LIMIT} characters break after a hyphen)`,
		},
	];
}

export function setRunProblems(set: AnswerSet): Found[] {
	const found: Found[] = [];
	set.entities.forEach((entity, i) => {
		const texts: [string, string | undefined][] = [
			['label', entity.label],
			['explain.standard', entity.explain.standard],
			['explain.hard', entity.explain.hard],
		];
		for (const [field, text] of texts) {
			if (text === undefined) continue;
			found.push(...runProblem(entity.id, `entities[${i}].${field}`, text));
		}
	});
	return found;
}

export function promptRunProblems(prompt: Prompt): Found[] {
	const found = [
		...runProblem(prompt.id, 'text', prompt.text),
		...(prompt.help === null ? [] : runProblem(prompt.id, 'help', prompt.help)),
	];
	for (const [id, words] of Object.entries(prompt.shown)) {
		if (words.label !== undefined) {
			found.push(...runProblem(id, `shown.${id}.label`, words.label));
		}
		if (words.line !== undefined) {
			found.push(...runProblem(id, `shown.${id}.line`, words.line));
		}
	}
	prompt.invalid.forEach((wrong, i) => {
		if (wrong.duringPlay) {
			found.push(...runProblem(wrong.id, `invalid[${i}].reason`, wrong.reason));
		}
	});
	return found;
}
