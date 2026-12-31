import {
	elapsedMs,
	GIVE_BACK_MS,
	HINT_AT_MS,
	LIMIT_MS,
	readBeatMs,
	repin,
	SAVE_EVERY_MS,
	type Stamp,
	startTimer,
	type Timer,
} from './clock.ts';
import type { Candidate, Verdict } from './match/judge.ts';
import { rankOf, stageOf } from './score.ts';
import type { Round, Stage } from './types.ts';

export const DRAFT_MAX = 80;
export const REJECTED_MAX = 12;

export interface PromptInfo {
	id: string;
	words: number;
}
export type Result =
	| {
			kind: 'answer';
			id: string;
			label: string;
			bits: number;
			typed: string;
			corrected: boolean;
	  }
	| { kind: 'miss'; typed: string };
export type Pending =
	| { kind: 'judge'; seq: number; input: string; final: boolean }
	| { kind: 'confirm'; input: string; answer: Candidate }
	| { kind: 'choose'; input: string; answers: Candidate[] };
export interface Live {
	timer: Timer;
	readMs: number;
	typedAt: number | null;
	bonusMs: number;
	explained: boolean;
	hinted: boolean;
	draft: string;
	pending: Pending | null;
}
export interface RoundState {
	v: 1;
	round: Round;
	day: number;
	relaxed: boolean;
	prompts: PromptInfo[];
	results: Result[];
	phase: 'live' | 'locked' | 'done';
	live: Live | null;
	rejected: string[];
	seq: number;
	closed: boolean;
}
export type RoundEvent = { at: Stamp } & (
	| {
			type: 'start';
			round: Round;
			day: number;
			relaxed: boolean;
			prompts: PromptInfo[];
	  }
	| { type: 'typed'; draft: string }
	| { type: 'submit' }
	| { type: 'verdict'; seq: number; verdict: Verdict }
	| { type: 'pick'; id: string }
	| { type: 'skip' }
	| { type: 'tick' }
	| { type: 'hide' }
	| { type: 'next' }
	| { type: 'close' }
);
export type Effect =
	| { type: 'shown'; prompt: number }
	| {
			type: 'judge';
			seq: number;
			prompt: number;
			input: string;
			final: boolean;
	  }
	| { type: 'ask'; input: string; answer: Candidate }
	| { type: 'choose'; input: string; answers: Candidate[] }
	| { type: 'explain'; input: string; reason: string; gaveBackMs: number }
	| { type: 'rejected'; input: string }
	| { type: 'hint' }
	| { type: 'locked'; prompt: number; result: Result }
	| { type: 'stage'; from: Stage; to: Stage }
	| { type: 'finished'; total: number; rank: number }
	| { type: 'save' };

interface Outcome {
	state: RoundState | null;
	effects: Effect[];
}

const unchanged = (state: RoundState | null): Outcome => ({
	state,
	effects: [],
});

export function totalOf(state: RoundState): number {
	let total = 0;
	for (const result of state.results) {
		if (result.kind === 'answer') total += result.bits;
	}
	return total;
}

function liveFor(prompt: PromptInfo | undefined, at: Stamp): Live {
	return {
		timer: startTimer(at),
		readMs: readBeatMs(prompt?.words ?? 0),
		typedAt: null,
		bonusMs: 0,
		explained: false,
		hinted: false,
		draft: '',
		pending: null,
	};
}

function lock(state: RoundState, result: Result): Outcome {
	const before = stageOf(totalOf(state));
	const results = [...state.results, result];
	const last = results.length >= state.prompts.length;
	const next: RoundState = {
		...state,
		results,
		phase: last ? 'done' : 'locked',
		live: null,
	};
	const total = totalOf(next);
	const after = stageOf(total);
	const effects: Effect[] = [
		{ type: 'locked', prompt: state.results.length, result },
	];
	if (after !== before)
		effects.push({ type: 'stage', from: before, to: after });
	if (last) effects.push({ type: 'finished', total, rank: rankOf(total) });
	effects.push({ type: 'save' });
	return { state: next, effects };
}

function answerResult(
	answer: Candidate,
	typed: string,
	corrected = false,
): Result {
	return {
		kind: 'answer',
		id: answer.id,
		label: answer.label,
		bits: answer.bits,
		typed,
		corrected,
	};
}

function withLive(state: RoundState, live: Live): RoundState {
	return { ...state, live };
}

function recordRejected(state: RoundState, input: string): string[] {
	if (
		input === '' ||
		state.rejected.includes(input) ||
		state.rejected.length >= REJECTED_MAX
	)
		return state.rejected;
	return [...state.rejected, input];
}

function onStart(
	state: RoundState | null,
	event: Extract<RoundEvent, { type: 'start' }>,
): Outcome {
	if (state !== null || event.prompts.length === 0) return unchanged(state);
	return {
		state: {
			v: 1,
			round: event.round,
			day: event.day,
			relaxed: event.relaxed,
			prompts: event.prompts,
			results: [],
			phase: 'live',
			live: liveFor(event.prompts[0], event.at),
			rejected: [],
			seq: 0,
			closed: false,
		},
		effects: [{ type: 'shown', prompt: 0 }, { type: 'save' }],
	};
}

function onTyped(state: RoundState, live: Live, draft: string): Outcome {
	const kept = Array.from(draft).slice(0, DRAFT_MAX).join('');
	const pending = live.pending;
	const withdrawn =
		pending !== null &&
		pending.kind !== 'judge' &&
		pending.input !== kept.trim();
	if (kept === live.draft && !withdrawn) return unchanged(state);
	return {
		state: withLive(state, {
			...live,
			draft: kept,
			pending: withdrawn ? null : pending,
		}),
		effects: [],
	};
}

function onSubmit(state: RoundState, live: Live): Outcome {
	const input = live.draft.trim();
	const pending = live.pending;
	if (input === '' || pending?.kind === 'judge') return unchanged(state);
	if (pending?.kind === 'confirm' && pending.input === input) {
		return lock(state, answerResult(pending.answer, input));
	}
	const seq = state.seq + 1;
	return {
		state: {
			...withLive(state, {
				...live,
				pending: { kind: 'judge', seq, input, final: false },
			}),
			seq,
		},
		effects: [
			{
				type: 'judge',
				seq,
				prompt: state.results.length,
				input,
				final: false,
			},
		],
	};
}

function onVerdict(
	state: RoundState,
	live: Live,
	seq: number,
	verdict: Verdict,
	at: Stamp,
): Outcome {
	const pending = live.pending;
	if (pending?.kind !== 'judge' || pending.seq !== seq) return unchanged(state);
	const input = pending.input;
	if (pending.final) {
		if (verdict.kind === 'accept')
			return lock(state, answerResult(verdict.answer, input));
		if (verdict.kind === 'confirm')
			return lock(state, answerResult(verdict.answer, input, true));
		return lock(
			{ ...state, rejected: recordRejected(state, input) },
			{ kind: 'miss', typed: input },
		);
	}
	switch (verdict.kind) {
		case 'accept':
			return lock(state, answerResult(verdict.answer, input));
		case 'confirm':
			return {
				state: withLive(state, {
					...live,
					pending: { kind: 'confirm', input, answer: verdict.answer },
				}),
				effects: [{ type: 'ask', input, answer: verdict.answer }],
			};
		case 'ambiguous':
			return {
				state: withLive(state, {
					...live,
					pending: { kind: 'choose', input, answers: verdict.answers },
				}),
				effects: [{ type: 'choose', input, answers: verdict.answers }],
			};
		case 'invalid':
		case 'reject': {
			const explains = verdict.kind === 'invalid' && verdict.duringPlay;
			const gave =
				explains && !state.relaxed && !live.explained
					? Math.min(GIVE_BACK_MS, usedOf(live, at))
					: 0;
			const next = {
				...withLive(state, {
					...live,
					pending: null,
					explained: live.explained || explains,
					bonusMs: live.bonusMs + gave,
				}),
				rejected: recordRejected(state, input),
			};
			const first: Effect =
				verdict.kind === 'invalid' && verdict.duringPlay
					? {
							type: 'explain',
							input,
							reason: verdict.reason,
							gaveBackMs: gave,
						}
					: { type: 'rejected', input };
			return { state: next, effects: [first, { type: 'save' }] };
		}
	}
}

function onPick(state: RoundState, live: Live, id: string): Outcome {
	const pending = live.pending;
	if (pending?.kind !== 'choose') return unchanged(state);
	const chosen = pending.answers.find((a) => a.id === id);
	if (chosen === undefined) return unchanged(state);
	return lock(state, answerResult(chosen, pending.input));
}

function onSkip(state: RoundState, live: Live): Outcome {
	if (!state.relaxed || live.pending?.kind === 'judge') return unchanged(state);
	return lock(state, { kind: 'miss', typed: live.draft.trim() });
}

function onNext(state: RoundState, at: Stamp): Outcome {
	const index = state.results.length;
	if (index < state.prompts.length) {
		return {
			state: {
				...state,
				phase: 'live',
				live: liveFor(state.prompts[index], at),
			},
			effects: [{ type: 'shown', prompt: index }, { type: 'save' }],
		};
	}
	const total = totalOf(state);
	return {
		state: { ...state, phase: 'done', live: null },
		effects: [
			{ type: 'finished', total, rank: rankOf(total) },
			{ type: 'save' },
		],
	};
}

function startOf(live: Live): number {
	return live.typedAt ?? live.readMs;
}

function usedOf(live: Live, at: Stamp): number {
	return Math.max(0, elapsedMs(live.timer, at) - startOf(live));
}

function deadlineOf(state: RoundState, live: Live): number {
	return LIMIT_MS[state.round] + live.bonusMs;
}

function isOver(state: RoundState, live: Live, at: Stamp): boolean {
	return !state.relaxed && usedOf(live, at) >= deadlineOf(state, live);
}

export function clockOf(
	state: RoundState,
	now: Stamp,
): {
	phase: 'idle' | 'untimed' | 'read' | 'run' | 'over';
	remainingMs: number | null;
	limitMs: number;
	usedMs: number;
} {
	const limitMs = LIMIT_MS[state.round];
	const live = state.live;
	if (state.phase !== 'live' || live === null)
		return { phase: 'idle', remainingMs: null, limitMs, usedMs: 0 };
	const usedMs = usedOf(live, now);
	if (state.relaxed)
		return { phase: 'untimed', remainingMs: null, limitMs, usedMs };
	const remainingMs = Math.max(0, deadlineOf(state, live) - usedMs);
	if (remainingMs === 0) return { phase: 'over', remainingMs, limitMs, usedMs };
	const phase = elapsedMs(live.timer, now) < startOf(live) ? 'read' : 'run';
	return { phase, remainingMs, limitMs, usedMs };
}

export function restore(state: RoundState, at: Stamp): RoundState {
	const live = state.live;
	if (!live) return state;
	return withLive(state, {
		...live,
		pending: null,
		timer: repin(live.timer, at),
	});
}

function timeUp(state: RoundState, live: Live): Outcome {
	const pending = live.pending;
	if (pending?.kind === 'judge') {
		if (pending.final) return unchanged(state);
		return {
			state: withLive(state, {
				...live,
				pending: { ...pending, final: true },
			}),
			effects: [],
		};
	}
	if (pending?.kind === 'confirm')
		return lock(state, answerResult(pending.answer, pending.input, true));
	if (pending?.kind === 'choose')
		return lock(state, { kind: 'miss', typed: pending.input });
	const input = live.draft.trim();
	if (input === '') return lock(state, { kind: 'miss', typed: '' });
	const seq = state.seq + 1;
	return {
		state: {
			...withLive(state, {
				...live,
				pending: { kind: 'judge', seq, input, final: true },
			}),
			seq,
		},
		effects: [
			{ type: 'judge', seq, prompt: state.results.length, input, final: true },
		],
	};
}

function onTick(state: RoundState, live: Live, at: Stamp): Outcome {
	const effects: Effect[] = [];
	let next = live;
	let hinted = false;
	if (
		state.round === 'standard' &&
		!live.hinted &&
		usedOf(live, at) >= HINT_AT_MS
	) {
		next = { ...next, hinted: true };
		effects.push({ type: 'hint' });
		hinted = true;
	}
	const sincePin = elapsedMs(live.timer, at) - live.timer.base;
	if (hinted || sincePin >= SAVE_EVERY_MS) {
		next = { ...next, timer: repin(next.timer, at) };
		effects.push({ type: 'save' });
	}
	if (effects.length === 0) return unchanged(state);
	return { state: withLive(state, next), effects };
}

function onHide(state: RoundState, at: Stamp): Outcome {
	const live = state.live;
	const next =
		state.phase === 'live' && live !== null
			? withLive(state, { ...live, timer: repin(live.timer, at) })
			: state;
	return { state: next, effects: [{ type: 'save' }] };
}

function onClose(state: RoundState): Outcome {
	if (state.phase === 'done') return unchanged(state);
	const results = [...state.results];
	if (state.phase === 'live' && state.live !== null)
		results.push({ kind: 'miss', typed: state.live.draft.trim() });
	while (results.length < state.prompts.length)
		results.push({ kind: 'miss', typed: '' });
	const next: RoundState = {
		...state,
		results,
		phase: 'done',
		live: null,
		closed: true,
	};
	const total = totalOf(next);
	return {
		state: next,
		effects: [
			{ type: 'finished', total, rank: rankOf(total) },
			{ type: 'save' },
		],
	};
}

function startClock(
	before: RoundState,
	outcome: Outcome,
	at: Stamp,
	typing: boolean,
): Outcome {
	const live = outcome.state?.live;
	if (outcome.state === null || !live || live.typedAt !== null) return outcome;
	if (outcome.state === before) return outcome;
	const sent = outcome.effects.some((e) => e.type === 'judge');
	const elapsed = elapsedMs(live.timer, at);
	if (!(typing || sent) || elapsed >= live.readMs) return outcome;
	return {
		state: withLive(outcome.state, { ...live, typedAt: elapsed }),
		effects: outcome.effects,
	};
}

function dispatch(state: RoundState, event: RoundEvent): Outcome {
	if (event.type === 'next') {
		return state.phase === 'locked'
			? onNext(state, event.at)
			: unchanged(state);
	}
	if (event.type === 'hide') return onHide(state, event.at);
	const live = state.live;
	if (state.phase !== 'live' || live === null) return unchanged(state);
	switch (event.type) {
		case 'typed':
			return startClock(
				state,
				onTyped(state, live, event.draft),
				event.at,
				event.draft !== '',
			);
		case 'submit':
			return startClock(state, onSubmit(state, live), event.at, false);
		case 'verdict':
			return onVerdict(state, live, event.seq, event.verdict, event.at);
		case 'pick':
			return onPick(state, live, event.id);
		case 'skip':
			return onSkip(state, live);
		case 'tick':
			return onTick(state, live, event.at);
		default:
			return unchanged(state);
	}
}

export function reduce(state: RoundState | null, event: RoundEvent): Outcome {
	if (event.type === 'start') return onStart(state, event);
	if (state === null) return unchanged(state);
	if (event.type === 'close') return onClose(state);
	let current = state;
	let live = state.phase === 'live' ? state.live : null;
	if (live !== null && event.at.session !== live.timer.anchor.session) {
		live = { ...live, timer: repin(live.timer, event.at) };
		current = withLive(current, live);
	}
	const effects: Effect[] = [];
	if (live !== null) {
		const waiting = live.pending?.kind === 'judge' && live.pending.final;
		const over = isOver(current, live, event.at);
		const passes = event.type === 'verdict' || event.type === 'hide';
		if (over && !waiting) {
			const up = timeUp(current, live);
			if (!passes) return up;
			current = up.state ?? current;
			effects.push(...up.effects);
		} else if (over && !passes) {
			return { state: current, effects };
		} else if (waiting && !passes) {
			return { state: current, effects };
		}
	}
	const out = dispatch(current, event);
	const rest =
		event.type === 'hide' && effects.some((e) => e.type === 'save')
			? out.effects.filter((e) => e.type !== 'save')
			: out.effects;
	return { state: out.state, effects: [...effects, ...rest] };
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
	typeof v === 'object' && v !== null && !Array.isArray(v);
const isString = (v: unknown): v is string => typeof v === 'string';
const isBool = (v: unknown): v is boolean => typeof v === 'boolean';
const isNum = (v: unknown): v is number =>
	typeof v === 'number' && Number.isFinite(v);
const isWhole = (v: unknown): v is number => Number.isInteger(v);
const isBits = (v: unknown): boolean => isWhole(v) && v >= 1 && v <= 8;

function isStamp(v: unknown): boolean {
	return isRecord(v) && isNum(v.wall) && isNum(v.mono) && isString(v.session);
}

function isCandidate(v: unknown): boolean {
	return isRecord(v) && isString(v.id) && isString(v.label) && isBits(v.bits);
}

function isResult(v: unknown): boolean {
	if (!isRecord(v)) return false;
	if (v.kind === 'miss') return isString(v.typed);
	return (
		v.kind === 'answer' &&
		isString(v.id) &&
		isString(v.label) &&
		isBits(v.bits) &&
		isString(v.typed) &&
		isBool(v.corrected)
	);
}

function isPending(v: unknown): boolean {
	if (v === null) return true;
	if (!isRecord(v) || !isString(v.input)) return false;
	if (v.kind === 'judge') return isWhole(v.seq) && isBool(v.final);
	if (v.kind === 'confirm') return isCandidate(v.answer);
	return (
		v.kind === 'choose' &&
		Array.isArray(v.answers) &&
		v.answers.every(isCandidate)
	);
}

function isLive(v: unknown): boolean {
	if (!isRecord(v)) return false;
	const timer = v.timer;
	return (
		isRecord(timer) &&
		isStamp(timer.anchor) &&
		isNum(timer.base) &&
		isNum(v.readMs) &&
		(v.typedAt === null || isNum(v.typedAt)) &&
		isNum(v.bonusMs) &&
		isBool(v.explained) &&
		isBool(v.hinted) &&
		isString(v.draft) &&
		isPending(v.pending)
	);
}

function fitsPhase(phase: unknown, results: number, prompts: number): boolean {
	if (phase === 'live') return results < prompts;
	if (phase === 'locked') return results >= 1 && results <= prompts;
	return results === prompts;
}

export function isRoundState(value: unknown): value is RoundState {
	if (!isRecord(value)) return false;
	const { prompts, results, rejected } = value;
	if (!Array.isArray(prompts) || !Array.isArray(results)) return false;
	if (!Array.isArray(rejected)) return false;
	return (
		value.v === 1 &&
		(value.round === 'standard' || value.round === 'hard') &&
		isWhole(value.day) &&
		isBool(value.relaxed) &&
		prompts.length >= 1 &&
		prompts.every((p) => isRecord(p) && isString(p.id) && isNum(p.words)) &&
		results.length <= prompts.length &&
		results.every(isResult) &&
		(value.phase === 'live' ||
			value.phase === 'locked' ||
			value.phase === 'done') &&
		(value.phase === 'live' ? isLive(value.live) : value.live === null) &&
		fitsPhase(value.phase, results.length, prompts.length) &&
		rejected.every(isString) &&
		isWhole(value.seq) &&
		isBool(value.closed)
	);
}
