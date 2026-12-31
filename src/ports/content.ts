import type { Round } from '../core/types.ts';
import type { Judge } from './judge.ts';

export interface PromptCard {
	id: string;
	text: string;
	words: number;
	help: string | null;
	count: number;
	hint: { first: string; letters: number } | null;
}

export interface PlayContent {
	prompts: PromptCard[];
	judge: Judge;
	about(prompt: number, id: string): string | null;
	pick(prompt: number, id: string): boolean;
}

export interface Listed {
	id: string;
	label: string;
	bits: number;
	about: string | null;
	link: string | null;
	pick: boolean;
}

export interface RevealContent {
	answers: Listed[][];
	known: (string | null)[][];
}

export interface ContentSource {
	play(round: Round, day: number): Promise<PlayContent | null>;
	reveal(round: Round, day: number): Promise<RevealContent | null>;
}
