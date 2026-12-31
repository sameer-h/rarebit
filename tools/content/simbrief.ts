import { LIMIT_MS } from '../../src/core/clock.ts';
import { AUDIENCE } from './panel.ts';
import type { Prompt } from './types.ts';

function wordsLine(affixes: string[]): string {
	if (affixes.length === 0) {
		return '- Some will use another name or an abbreviation.';
	}
	return '- Some will use another name, an abbreviation, or add or drop a word.';
}

export function simBrief(prompt: Prompt): string {
	const seconds = LIMIT_MS[prompt.round] / 1000;
	return [
		'You are helping to test a trivia game by playing the part of its players.',
		`The game: each day it shows a few short prompts. A player sees one prompt, has ${seconds} seconds, and types ONE answer into a box. Any answer on the game's hidden list is accepted, but the score is higher the rarer the answer is, that is, the fewer other players give it. So players do not simply type the first thing that comes to mind: many reach for something they hope few others will say, some play safe with an answer they are sure of, and under time pressure plenty of them misspell, use another name for the same thing, or give something that is not really an answer at all.`,
		`The prompt is:\n\n${prompt.text}`,
		`The players are ${AUDIENCE[prompt.round]}.`,
		'Your job: write what 300 different players would type. One typed answer per player, exactly as they would type it in a hurry on a phone or a laptop: their own capital letters or none, their own spacing and hyphens, their typos, their abbreviations, their half-remembered names.',
		[
			'Make the 300 a believable crowd, not a tidy list:',
			'- Many players will give the same well-known answers, so repeats are expected and wanted. A crowd is top-heavy.',
			'- A good share will reach for less common answers, including ones they only half remember.',
			'- Some will misspell (swapped letters, a missing letter, a doubled letter).',
			wordsLine(prompt.affixes),
			'- Some will give something near the topic that is not what the prompt asks for, but that a real player might well believe is right.',
			'- A few will type nonsense, a joke, or give up with something like "idk".',
		].join('\n'),
		"Do not look anything up. Do not open any file in this repository other than this one. Do not try to find the game's answer list: the point is to see what real players type without it.",
		'Reply with one JSON array of exactly 300 strings and nothing else, for example ["first answer", "second answer"]. Count them before you finish.',
	].join('\n\n');
}
