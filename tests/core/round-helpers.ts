import type { Stamp } from '../../src/core/clock.ts';
import type { Candidate, Verdict } from '../../src/core/match/judge.ts';
import {
	type Effect,
	type PromptInfo,
	type RoundEvent,
	type RoundState,
	reduce,
} from '../../src/core/round.ts';
import type { Round } from '../../src/core/types.ts';

export const at = (ms: number, session = 's1'): Stamp => ({
	wall: 1_000_000 + ms,
	mono: 5_000 + ms,
	session,
});
export const prompts = (n = 2): PromptInfo[] =>
	Array.from({ length: n }, (_, i) => ({ id: `p${i + 1}`, words: 4 }));
export const python: Candidate = { id: 'python', label: 'Python', bits: 1 };
export const perl: Candidate = { id: 'perl', label: 'Perl', bits: 5 };
export const accept = (answer: Candidate): Verdict => ({
	kind: 'accept',
	answer,
	via: 'exact',
});
export const confirm = (answer: Candidate): Verdict => ({
	kind: 'confirm',
	answer,
	via: 'typo',
});
export const ambiguous = (...answers: Candidate[]): Verdict => ({
	kind: 'ambiguous',
	answers,
	via: 'typo',
});
export const invalid = (duringPlay = true): Verdict => ({
	kind: 'invalid',
	id: 'html',
	reason: 'HTML is a markup language.',
	duringPlay,
});
export const reject: Verdict = { kind: 'reject', why: 'no-match' };

type Without<T, K extends string> = T extends unknown ? Omit<T, K> : never;
export type Step = Without<RoundEvent, 'at'> & { ms: number; session?: string };

export function play(steps: Step[], from: RoundState | null = null) {
	let state = from;
	const effects: Effect[] = [];
	for (const { ms, session, ...rest } of steps) {
		const r = reduce(state, { ...rest, at: at(ms, session) } as RoundEvent);
		state = r.state;
		effects.push(...r.effects);
	}
	return {
		state: state as RoundState,
		effects,
		types: effects.map((e) => e.type),
	};
}
export const begin = (
	o: { round?: Round; relaxed?: boolean; n?: number } = {},
): Step => ({
	type: 'start',
	ms: 0,
	round: o.round ?? 'standard',
	day: 20_800,
	relaxed: o.relaxed ?? false,
	prompts: prompts(o.n ?? 2),
});
export const answer = (
	text: string,
	verdict: Verdict,
	ms: number,
	seq: number,
): Step[] => [
	{ type: 'typed', ms, draft: text },
	{ type: 'submit', ms: ms + 10 },
	{ type: 'verdict', ms: ms + 20, seq, verdict },
];
