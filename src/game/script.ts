import type { DailyRoot } from '../content/daily.ts';
import { MAX_BITS, totalBits } from '../core/score.ts';
import type { Round } from '../core/types.ts';
import { strings } from '../theme.ts';
import type { Slot } from './session.ts';
import { roundNumber, summaryOf } from './views.ts';

export type ScriptStep =
	| { do: 'choose'; sound: 'on' | 'muted' }
	| { do: 'start'; relaxed: boolean }
	| { do: 'type'; text: string }
	| { do: 'enter' }
	| { do: 'pick'; label: string }
	| { do: 'skip' }
	| { do: 'key'; key: string }
	| { do: 'next' };

export interface Script {
	round: Round;
	relaxed: boolean;
	steps: ScriptStep[];
	bits: number[];
	glyphs: string;
}

export type Hands = {
	[K in ScriptStep['do']]: (
		step: Extract<ScriptStep, { do: K }>,
	) => void | Promise<void>;
};

const answer = (text: string): ScriptStep[] => [
	{ do: 'type', text },
	{ do: 'enter' },
];

const onward: ScriptStep[] = [{ do: 'key', key: 'x' }, { do: 'next' }];

const begin = (sound: 'on' | 'muted', relaxed: boolean): ScriptStep[] => [
	{ do: 'choose', sound },
	{ do: 'start', relaxed },
];

const clean = (texts: string[]): ScriptStep[] =>
	texts.flatMap((text) => [...answer(text), ...onward]);

export const SCRIPTS: Record<string, Script> = {
	'standard-clean': {
		round: 'standard',
		relaxed: false,
		steps: [
			...begin('muted', false),
			...clean(['Java', 'cd', '200 OK', 'add', 'Array', 'MD5']),
		],
		bits: [1, 1, 1, 1, 1, 1],
		glyphs: '▁▁▁▁▁▁',
	},
	'standard-mixed': {
		round: 'standard',
		relaxed: true,
		steps: [
			...begin('on', true),
			...answer('html'),
			...answer('pyhton'),
			{ do: 'enter' },
			...onward,
			...answer('ggrep'),
			...answer('chmod'),
			...onward,
			...answer('404 forbidden'),
			{ do: 'pick', label: '403 Forbidden' },
			...onward,
			{ do: 'skip' },
			{ do: 'next' },
			...answer('tries'),
			{ do: 'enter' },
			...onward,
			...answer('sha-1'),
			...onward,
		],
		bits: [1, 3, 2, 0, 5, 1],
		glyphs: '▁▃▂·▅▁',
	},
	'hard-clean': {
		round: 'hard',
		relaxed: false,
		steps: [
			...begin('muted', false),
			...clean([
				'Heapsort',
				"Kruskal's algorithm",
				'SHA-3',
				'chmod',
				'diff',
				'Heap',
			]),
		],
		bits: [3, 3, 3, 3, 3, 3],
		glyphs: '▃▃▃▃▃▃',
	},
};

export function rootFor(script: string | null): DailyRoot {
	return script === null ? 'd' : 't';
}

export async function runScript(
	script: Script,
	hands: Hands,
	settle: () => Promise<void>,
): Promise<void> {
	for (const step of script.steps) {
		await act(hands, step);
		await settle();
	}
}

function act(hands: Hands, step: ScriptStep): void | Promise<void> {
	switch (step.do) {
		case 'choose':
			return hands.choose(step);
		case 'start':
			return hands.start(step);
		case 'type':
			return hands.type(step);
		case 'enter':
			return hands.enter(step);
		case 'pick':
			return hands.pick(step);
		case 'skip':
			return hands.skip(step);
		case 'key':
			return hands.key(step);
		case 'next':
			return hands.next(step);
	}
}

export function checkScript(script: Script, slot: Slot): string[] {
	const { record } = slot;
	if (slot.status !== 'done' || record === null)
		return [`the round is ${slot.status}, not done`];
	const wrong: string[] = [];
	if (record.bits.join() !== script.bits.join())
		wrong.push(`bits ${record.bits.join()} for ${script.bits.join()}`);
	if (record.relaxed !== script.relaxed)
		wrong.push(`relaxed is ${record.relaxed}`);
	const summary = summaryOf(slot);
	if (summary === null) return [...wrong, 'no summary'];
	const first = [
		`${strings.name} #${roundNumber(record.day)}`,
		strings.roundName[slot.round],
		`${totalBits(record.bits)}/${MAX_BITS * 6}`,
		...(script.relaxed ? [strings.relaxedMark] : []),
	].join(' · ');
	const lines = summary.share.split('\n');
	if (lines.length !== 2) wrong.push(`the share has ${lines.length} lines`);
	if (lines[0] !== first) wrong.push(`the share begins ${lines[0]}`);
	if (lines[1] !== script.glyphs)
		wrong.push(`the share's glyphs are ${lines[1]}`);
	if (summary.prompts.length !== 6)
		wrong.push(`the summary lists ${summary.prompts.length} prompts`);
	return wrong;
}
