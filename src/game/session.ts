import { createDriver, type Driver, type PlayerEvent } from '../core/driver.ts';
import { type DayRecord, toRecord } from '../core/history.ts';
import type { Effect, RoundState } from '../core/round.ts';
import { openSave, type Save } from '../core/save.ts';
import { ROUNDS, type Round } from '../core/types.ts';
import type { Clock } from '../ports/clock.ts';
import type {
	ContentSource,
	PlayContent,
	RevealContent,
} from '../ports/content.ts';
import type { Judge } from '../ports/judge.ts';
import type { KeyValueStore } from '../ports/store.ts';

export interface GamePorts {
	store: KeyValueStore;
	clock: Clock;
	content: ContentSource;
	today(): number;
}

export type SlotStatus =
	'loading' | 'new' | 'live' | 'done' | 'closed' | 'unavailable';

export type Lasting =
	| { kind: 'explain'; reason: string; gaveBackMs: number }
	| { kind: 'rejected'; input: string };

export interface Slot {
	round: Round;
	status: SlotStatus;
	state: RoundState | null;
	content: PlayContent | null;
	answers: RevealContent | null;
	listMissing: boolean;
	record: DayRecord | null;
	showing: number | null;
	hinted: boolean;
	last: Lasting | null;
}

export interface Game {
	readonly save: Save;
	readonly error: string | null;
	slot(round: Round): Slot;
	open(): Promise<void>;
	start(round: Round, relaxed: boolean): Promise<boolean>;
	send(round: Round, event: PlayerEvent): Promise<void>;
	dismiss(round: Round): Promise<void>;
	stale(): boolean;
	subscribe(fn: () => void): () => void;
	listen(fn: (round: Round, effect: Effect) => void): () => void;
}

interface Track {
	round: Round;
	driver: Driver;
	opened: boolean;
	unavailable: boolean;
	day: number;
	content: PlayContent | null;
	answers: RevealContent | null;
	listMissing: boolean;
	showing: number | null;
	hinted: boolean;
	last: Lasting | null;
	starting: boolean;
	finished: { state: RoundState; record: DayRecord } | null;
	slot: Slot;
}

const SLOT_KEYS: readonly (keyof Slot)[] = [
	'round',
	'status',
	'state',
	'content',
	'answers',
	'listMissing',
	'record',
	'showing',
	'hinted',
	'last',
];

function errorText(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

function inPlay(state: RoundState | null): boolean {
	return state?.phase === 'live' || state?.phase === 'locked';
}

export function createGame(ports: GamePorts): Game {
	const { clock, content, today } = ports;
	const save = openSave(ports.store);
	const subscribers = new Set<() => void>();
	const listeners = new Set<(round: Round, effect: Effect) => void>();
	let error: string | null = null;
	let opening: Promise<void> | null = null;
	let openedDay: number | null = null;
	let notifying = false;

	function fail(cause: unknown): void {
		error = errorText(cause);
		notify();
	}

	function notify(): void {
		if (notifying) return;
		notifying = true;
		try {
			for (const fn of [...subscribers]) {
				try {
					fn();
				} catch (cause) {
					error = errorText(cause);
				}
			}
		} finally {
			notifying = false;
		}
	}

	function recordOf(t: Track, state: RoundState | null): DayRecord | null {
		const saved = save.history(t.round).find((r) => r.day === t.day);
		if (saved !== undefined) return saved;
		if (state?.phase !== 'done' || state.day !== t.day) return null;
		if (t.finished?.state !== state)
			t.finished = { state, record: toRecord(state) };
		return t.finished.record;
	}

	function statusOf(
		t: Track,
		state: RoundState | null,
		record: DayRecord | null,
	): SlotStatus {
		if (!t.opened) return 'loading';
		if (t.unavailable)
			return record === null
				? 'unavailable'
				: record.closed
					? 'closed'
					: 'done';
		if (inPlay(state) || t.showing !== null) return 'live';
		if (record?.closed) return 'closed';
		if (record !== null) return 'done';
		return 'new';
	}

	function build(t: Track): Slot {
		const state = t.driver.state;
		const record = recordOf(t, state);
		return {
			round: t.round,
			status: statusOf(t, state, record),
			state,
			content: t.content,
			answers: t.answers,
			listMissing: t.listMissing,
			record,
			showing: t.showing,
			hinted: t.hinted,
			last: t.last,
		};
	}

	function refresh(t: Track): void {
		const next = build(t);
		if (SLOT_KEYS.every((key) => next[key] === t.slot[key])) return;
		t.slot = next;
		notify();
	}

	function track(round: Round): Track {
		const judge: Judge = {
			judge: (prompt, input) =>
				t.content?.judge.judge(prompt, input) ?? {
					kind: 'reject',
					why: 'no-match',
				},
		};
		const t: Track = {
			round,
			driver: createDriver({
				round,
				clock,
				judge,
				save,
				onEffect: (effect) => heard(t, effect),
				onError: fail,
			}),
			opened: false,
			unavailable: false,
			day: today(),
			content: null,
			answers: null,
			listMissing: false,
			showing: null,
			hinted: false,
			last: null,
			starting: false,
			finished: null,
			slot: {
				round,
				status: 'loading',
				state: null,
				content: null,
				answers: null,
				listMissing: false,
				record: null,
				showing: null,
				hinted: false,
				last: null,
			},
		};
		return t;
	}

	function heard(t: Track, effect: Effect): void {
		switch (effect.type) {
			case 'locked':
				t.showing = effect.prompt;
				t.hinted = false;
				t.last = null;
				break;
			case 'shown':
				t.showing = null;
				break;
			case 'hint':
				t.hinted = true;
				break;
			case 'explain':
				t.last = {
					kind: 'explain',
					reason: effect.reason,
					gaveBackMs: effect.gaveBackMs,
				};
				break;
			case 'rejected':
				t.last = { kind: 'rejected', input: effect.input };
				break;
		}
		refresh(t);
		for (const fn of [...listeners]) {
			try {
				fn(t.round, effect);
			} catch (cause) {
				fail(cause);
			}
		}
	}

	const tracks: Record<Round, Track> = {
		standard: track('standard'),
		hard: track('hard'),
	};

	async function settle(t: Track): Promise<void> {
		refresh(t);
		const status = t.slot.status;
		if ((status !== 'done' && status !== 'closed') || t.answers !== null)
			return;
		const day = t.day;
		t.listMissing = false;
		refresh(t);
		let answers: RevealContent | null = null;
		try {
			answers = await content.reveal(t.round, day);
		} catch (cause) {
			fail(cause);
		}
		if (t.day !== day) return;
		if (answers !== null) t.answers = answers;
		t.listMissing = t.answers === null;
		refresh(t);
	}

	const idsOf = (play: PlayContent) => play.prompts.map((p) => p.id);

	function unavailable(t: Track): null {
		t.unavailable = true;
		t.content = null;
		t.answers = null;
		t.listMissing = true;
		t.opened = true;
		refresh(t);
		return null;
	}

	async function fetchPlay(t: Track, day: number): Promise<PlayContent | null> {
		try {
			return await content.play(t.round, day);
		} catch (cause) {
			fail(cause);
			return null;
		}
	}

	async function load(
		t: Track,
		day: number,
	): Promise<'none' | 'live' | 'done' | 'closed' | null> {
		const saved = save.active(t.round);
		const wanted =
			saved !== null && saved.phase !== 'done' && saved.day >= day
				? saved.day
				: day;
		const play = await fetchPlay(t, wanted);
		if (t.day !== wanted) {
			t.answers = null;
			t.listMissing = false;
		}
		t.day = wanted;
		if (play === null) return unavailable(t);
		t.content = play;
		t.unavailable = false;
		const found = await t.driver.resume(day, idsOf(play));
		const state = t.driver.state;
		t.showing = state?.phase === 'locked' ? state.results.length - 1 : null;
		t.hinted = state?.live?.hinted ?? false;
		t.last = null;
		t.opened = true;
		return found;
	}

	async function openRound(t: Track, day: number): Promise<void> {
		try {
			if ((await load(t, day)) !== null) await settle(t);
		} catch (cause) {
			t.opened = true;
			refresh(t);
			fail(cause);
		}
	}

	return {
		save,
		get error() {
			return error;
		},
		slot: (round) => tracks[round].slot,
		open() {
			opening ??= (async () => {
				const day = today();
				openedDay = day;
				await Promise.all(ROUNDS.map((round) => openRound(tracks[round], day)));
			})();
			return opening;
		},
		async start(round, relaxed) {
			const t = tracks[round];
			if (t.starting || inPlay(t.driver.state)) return false;
			t.starting = true;
			try {
				const day = today();
				const found = await load(t, day);
				if (found === null) return false;
				let started = false;
				if (found === 'none' || found === 'closed') {
					if (t.day !== day) {
						const play = await fetchPlay(t, day);
						t.day = day;
						t.answers = null;
						t.listMissing = false;
						if (play === null) {
							unavailable(t);
							return false;
						}
						t.content = play;
					}
					const prompts = t.content?.prompts ?? [];
					started = await t.driver.start(
						day,
						relaxed,
						prompts.map((p) => ({ id: p.id, words: p.words })),
					);
				}
				await settle(t);
				return started;
			} catch (cause) {
				fail(cause);
				return false;
			} finally {
				t.starting = false;
			}
		},
		async send(round, event) {
			const t = tracks[round];
			try {
				await t.driver.send(event);
			} catch (cause) {
				fail(cause);
			}
			refresh(t);
		},
		async dismiss(round) {
			const t = tracks[round];
			try {
				if (t.driver.state?.phase === 'locked')
					await t.driver.send({ type: 'next' });
				else t.showing = null;
				await settle(t);
			} catch (cause) {
				fail(cause);
			}
			refresh(t);
		},
		stale: () =>
			openedDay !== null &&
			today() !== openedDay &&
			ROUNDS.every((round) => tracks[round].slot.status !== 'live'),
		subscribe(fn) {
			subscribers.add(fn);
			return () => {
				subscribers.delete(fn);
			};
		},
		listen(fn) {
			listeners.add(fn);
			return () => {
				listeners.delete(fn);
			};
		},
	};
}
