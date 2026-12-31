import type { Ink, Semantic } from '../../tools/theme/css.ts';

const both = (slot: string) => ({ standard: slot, hard: slot });

export const semantic: Semantic = {
	bg: both('k0'),
	panel: both('k1'),
	line: both('k2'),
	dim: both('k3'),
	soft: both('k4'),
	fg: both('k5'),
	accent: { standard: 'b5', hard: 'a2' },
	bad: both('r2'),
	'level-1': both('b1'),
	'level-2': both('b2'),
	'level-3': both('b3'),
	'level-4': both('b4'),
	'level-5': both('b5'),
	'level-6': both('b6'),
	'level-7': both('b7'),
	'level-8': both('b8'),
};

export const inks: Ink[] = [
	{
		stage: 0,
		round: 'standard',
		tokens: ['dim', 'bad'],
		slot: 'k5',
		strength: 0.6,
	},
	{ stage: 0, round: 'hard', tokens: ['fg'], slot: 'a3', strength: 1 },
	{
		stage: 0,
		round: 'hard',
		tokens: ['dim', 'bad'],
		slot: 'a2',
		strength: 0.77,
	},
	{
		stage: 1,
		round: 'hard',
		tokens: ['dim', 'bad'],
		slot: 'a2',
		strength: 0.77,
	},
];
