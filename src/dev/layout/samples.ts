import type { PromptView } from '../../game/views.ts';

export const SAMPLE_STATES = [
	'reading',
	'typing',
	'notes',
	'reveal',
	'reveal-last',
] as const;

export type SampleState = (typeof SAMPLE_STATES)[number];

export function sampleStateOf(value: string | null): SampleState {
	return SAMPLE_STATES.find((s) => s === value) ?? 'typing';
}

const base: PromptView = {
	round: 'standard',
	stage: 0,
	index: 0,
	of: 6,
	text: 'Name a command you could type at a shell prompt to list, move, copy, or search files',
	help: 'Programs that ship with the system count, and so do the ones every shell comes with.',
	count: 25,
	timer: null,
	draft: '',
	locked: false,
	lights: 0,
	notes: [],
	choices: [],
	result: null,
	about: null,
	mark: null,
	last: false,
};

export const SAMPLES: Record<SampleState, PromptView> = {
	reading: base,
	typing: { ...base, timer: { seconds: 31, total: 45 }, draft: 'gre' },
	notes: {
		...base,
		timer: { seconds: 19, total: 45 },
		draft: 'grp',
		notes: [
			{ kind: 'hint', text: 'Hint: starts with s, 3 letters' },
			{ kind: 'rejected', text: 'Not on the list: lss' },
			{ kind: 'ask', text: 'Did you mean grep? Press Enter again.' },
		],
	},
	reveal: {
		...base,
		stage: 2,
		index: 2,
		timer: { seconds: 22, total: 45 },
		draft: 'grep',
		locked: true,
		lights: 2,
		result: 'grep: 2 of 8 bits',
		about:
			'The grep command scans files for lines that match a pattern, and its name came from an early editor command: global regular expression print',
		mark: 'pick',
	},
	'reveal-last': {
		...base,
		stage: 2,
		index: 5,
		timer: { seconds: 9, total: 45 },
		draft: 'egrep',
		locked: true,
		lights: 7,
		result: 'egrep: 7 of 8 bits',
		about:
			'The grep command scans files for lines that match a pattern, and its name came from an early editor command: global regular expression print',
		mark: 'pick',
		last: true,
	},
};
