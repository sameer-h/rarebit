import type { Round, Stage } from '../../src/core/types.ts';
import { contrastRatio, mixHex } from './colour.ts';
import type { Palette, Slot } from './pal.ts';
import { resolveStage } from './stages.ts';

export type Semantic = Record<string, Record<Round, Slot>>;

export interface Ink {
	stage: Stage;
	round: Round;
	tokens: string[];
	slot: Slot;
	strength: number;
}

const STAGES: Stage[] = [0, 1, 2, 3];
const ROUNDS: Round[] = ['standard', 'hard'];

function inked(
	p: Palette,
	semantic: Semantic,
	inks: Ink[],
	stage: Stage,
	round: Round,
): Map<string, string> {
	const under = resolveStage(p, stage, round).get(semantic.bg?.[round] ?? '');
	const out = new Map<string, string>();
	for (const ink of inks) {
		const full = p.slots.get(ink.slot);
		if (full === undefined || under === undefined)
			throw new Error(`an ink needs a colour that exists, not ${ink.slot}`);
		for (const token of ink.tokens) {
			if (semantic[token] === undefined)
				throw new Error(`an ink names an unknown token ${token}`);
			if (ink.stage === stage && ink.round === round)
				out.set(token, mixHex(full, under, 1 - ink.strength));
		}
	}
	return out;
}

export function tokenColours(
	p: Palette,
	semantic: Semantic,
	inks: Ink[],
	stage: Stage,
	round: Round,
): Map<string, string> {
	const shown = resolveStage(p, stage, round);
	const own = inked(p, semantic, inks, stage, round);
	const out = new Map<string, string>();
	for (const [token, slots] of Object.entries(semantic)) {
		const hex = own.get(token) ?? shown.get(slots[round]);
		if (hex === undefined)
			throw new Error(`semantic token ${token} has no colour`);
		out.set(token, hex);
	}
	return out;
}

function block(
	selector: string,
	p: Palette,
	semantic: Semantic,
	inks: Ink[],
	stage: Stage,
	round: Round,
) {
	const lines = [`${selector} {`];
	for (const [slot, hex] of resolveStage(p, stage, round))
		lines.push(`\t--${slot}: ${hex};`);
	const own = inked(p, semantic, inks, stage, round);
	for (const [token, slots] of Object.entries(semantic))
		lines.push(`\t--${token}: ${own.get(token) ?? `var(--${slots[round]})`};`);
	lines.push('}');
	return lines.join('\n');
}

export function paletteCss(
	p: Palette,
	semantic: Semantic,
	inks: Ink[],
): string {
	const blocks = [block(':root', p, semantic, inks, 3, 'standard')];
	for (const stage of STAGES)
		for (const round of ROUNDS)
			blocks.push(
				block(
					`[data-stage="${stage}"][data-round="${round}"]`,
					p,
					semantic,
					inks,
					stage,
					round,
				),
			);
	return `${blocks.join('\n\n')}\n`;
}

const PAIRS: { name: string; a: string; b: string; min: number }[] = [
	{ name: 'fg/bg', a: 'fg', b: 'bg', min: 7 },
	{ name: 'fg/panel', a: 'fg', b: 'panel', min: 7 },
	{ name: 'dim/bg', a: 'dim', b: 'bg', min: 4.9 },
	{ name: 'dim/panel', a: 'dim', b: 'panel', min: 4.9 },
	{ name: 'fg/dim', a: 'fg', b: 'dim', min: 2.4 },
	{ name: 'line/bg', a: 'line', b: 'bg', min: 3 },
	{ name: 'line/panel', a: 'line', b: 'panel', min: 3 },
	{ name: 'accent/bg', a: 'accent', b: 'bg', min: 3 },
	{ name: 'bad/bg', a: 'bad', b: 'bg', min: 3 },
	...[1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({
		name: `level-${n}/panel`,
		a: `level-${n}`,
		b: 'panel',
		min: 3,
	})),
];

export function paletteReport(
	p: Palette,
	semantic: Semantic,
	inks: Ink[],
): {
	stage: Stage;
	round: Round;
	pairs: { name: string; ratio: number; min: number }[];
}[] {
	const out = [];
	for (const stage of STAGES)
		for (const round of ROUNDS) {
			const shown = tokenColours(p, semantic, inks, stage, round);
			const colour = (token: string): string => {
				const hex = shown.get(token);
				if (hex === undefined)
					throw new Error(`semantic token ${token} has no colour`);
				return hex;
			};
			out.push({
				stage,
				round,
				pairs: PAIRS.map((pr) => ({
					name: pr.name,
					ratio: contrastRatio(colour(pr.a), colour(pr.b)),
					min: pr.min,
				})),
			});
		}
	return out;
}
