import { cardOf, cardText } from '../cards.ts';
import { checkLoaded } from '../rules.ts';
import { findPrompt, isOut, type Out } from './shared.ts';

export function cardArgs(
	args: string[],
): { prompt: string; all: boolean } | null {
	const all = args.filter((a) => a === '--all');
	const rest = args.filter((a) => a !== '--all');
	const [prompt] = rest;
	if (all.length > 1 || rest.length !== 1 || prompt === undefined) return null;
	if (prompt.startsWith('--')) return null;
	return { prompt, all: all.length === 1 };
}

export function card(dir: string, id: string, all = false): Out {
	const { tree, problems } = checkLoaded(dir);
	const prompt = findPrompt(tree, id);
	if (isOut(prompt)) return prompt;
	const found = cardOf(tree, prompt, problems);
	return { lines: cardText(found, all), ok: found.problems.length === 0 };
}
