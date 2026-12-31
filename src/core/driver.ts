import type { Clock } from '../ports/clock.ts';
import type { Judge } from '../ports/judge.ts';
import { toRecord } from './history.ts';
import type { Verdict } from './match/judge.ts';
import {
	type Effect,
	type PromptInfo,
	type RoundEvent,
	type RoundState,
	reduce,
	restore,
} from './round.ts';
import type { Save } from './save.ts';
import type { Round } from './types.ts';

export type PlayerEvent =
	| { type: 'typed'; draft: string }
	| { type: 'submit' }
	| { type: 'pick'; id: string }
	| { type: 'skip' }
	| { type: 'tick' }
	| { type: 'hide' }
	| { type: 'next' };

export interface DriverPorts {
	round: Round;
	clock: Clock;
	judge: Judge;
	save: Save;
	onEffect?: (effect: Effect, state: RoundState) => void;
	onError?: (error: unknown) => void;
}

export interface Driver {
	readonly state: RoundState | null;
	resume(
		today: number,
		prompts?: readonly string[],
	): Promise<'none' | 'live' | 'done' | 'closed'>;
	start(day: number, relaxed: boolean, prompts: PromptInfo[]): Promise<boolean>;
	send(event: PlayerEvent): Promise<void>;
}

const NO_MATCH: Verdict = { kind: 'reject', why: 'no-match' };

export function createDriver(ports: DriverPorts): Driver {
	const { round, clock, judge, save, onEffect, onError } = ports;
	let state: RoundState | null = null;
	let queue: Promise<unknown> = Promise.resolve();

	function enqueue<T>(task: () => Promise<T>): Promise<T> {
		const run = queue.then(task);
		queue = run.then(
			() => undefined,
			() => undefined,
		);
		return run;
	}

	function report(error: unknown): void {
		try {
			onError?.(error);
		} catch {}
	}

	async function ask(prompt: number, input: string): Promise<Verdict> {
		try {
			return await judge.judge(prompt, input);
		} catch (error) {
			report(error);
			return NO_MATCH;
		}
	}

	async function handle(event: RoundEvent): Promise<void> {
		const outcome = reduce(state, event);
		state = outcome.state;
		const after = outcome.state;
		if (after === null) return;
		const asks: Extract<Effect, { type: 'judge' }>[] = [];
		for (const effect of outcome.effects) {
			try {
				onEffect?.(effect, after);
			} catch (error) {
				report(error);
			}
			if (effect.type === 'judge') asks.push(effect);
			else if (effect.type === 'save') save.setActive(round, after);
			else if (effect.type === 'finished') save.addDay(round, toRecord(after));
		}
		for (const effect of asks) {
			const verdict = await ask(effect.prompt, effect.input);
			await handle({
				type: 'verdict',
				seq: effect.seq,
				verdict,
				at: clock.now(),
			});
		}
	}

	return {
		get state() {
			return state;
		},
		resume: (today, prompts) =>
			enqueue(async () => {
				if (state?.phase === 'live' || state?.phase === 'locked') return 'live';
				const saved = save.active(round);
				if (saved === null) {
					state = null;
					return 'none';
				}
				if (saved.phase === 'done') {
					if (saved.day === today) {
						state = restore(saved, clock.now());
						return 'done';
					}
					save.setActive(round, null);
					state = null;
					return 'none';
				}
				if (save.history(round).some((r) => r.day === saved.day)) {
					save.setActive(round, null);
					state = null;
					return 'none';
				}
				const answered = saved.results.length >= saved.prompts.length;
				if (saved.day < today && answered) {
					state = saved;
					await handle({ type: 'next', at: clock.now() });
					save.setActive(round, null);
					state = null;
					return 'none';
				}
				const same =
					prompts === undefined ||
					(prompts.length === saved.prompts.length &&
						prompts.every((id, i) => id === saved.prompts[i]?.id));
				if (saved.day >= today && same) {
					state = restore(saved, clock.now());
					await handle({ type: 'tick', at: clock.now() });
					return state?.phase === 'done' ? 'done' : 'live';
				}
				state = restore(saved, clock.now());
				await handle({ type: 'close', at: clock.now() });
				save.setActive(round, null);
				state = null;
				return 'closed';
			}),
		start: (day, relaxed, prompts) =>
			enqueue(async () => {
				if (
					prompts.length === 0 ||
					state !== null ||
					save.active(round) !== null ||
					save.history(round).some((r) => r.day === day)
				)
					return false;
				await handle({
					type: 'start',
					round,
					day,
					relaxed,
					prompts,
					at: clock.now(),
				});
				return true;
			}),
		send: (event) =>
			enqueue(() => handle({ ...event, at: clock.now() } as RoundEvent)),
	};
}
