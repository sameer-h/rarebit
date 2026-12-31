import type { Stamp } from '../core/clock.ts';
import { dayNumber, parseDayKey } from '../core/day.ts';
import { type DayRecord, streak } from '../core/history.ts';
import { clockOf, type RoundState, totalOf } from '../core/round.ts';
import { MAX_BITS, rankOf, stageOf } from '../core/score.ts';
import { shareText } from '../core/share.ts';
import type { Round, Stage } from '../core/types.ts';
import type { Listed } from '../ports/content.ts';
import { strings } from '../theme.ts';
import { bitsShown } from './link.ts';
import type { Slot, SlotStatus } from './session.ts';

export type Note = {
	kind: 'hint' | 'explain' | 'rejected' | 'ask';
	text: string;
};

export interface PromptView {
	round: Round;
	stage: Stage;
	index: number;
	of: number;
	text: string;
	help: string | null;
	count: number;
	timer: { seconds: number; total: number } | null;
	draft: string;
	locked: boolean;
	lights: number;
	notes: Note[];
	choices: { id: string; label: string }[];
	result: string | null;
	about: string | null;
	mark: Mark | null;
	last: boolean;
}

export type Mark = 'egg' | 'pick';

export interface SummaryAnswer {
	label: string;
	about: string | null;
	link: string | null;
	mark: Mark | null;
}

export interface CardView {
	round: Round;
	status: SlotStatus;
	stage: Stage;
	line: string;
	streak: number;
	action: string | null;
}

export interface SummaryView {
	round: Round;
	stage: Stage;
	total: string;
	rank: string;
	share: string;
	closed: boolean;
	list: 'loading' | 'ready' | 'missing';
	prompts: {
		text: string;
		count: number;
		yours: SummaryAnswer | null;
		could: { label: string; bits: number }[];
		groups: { bits: number; answers: SummaryAnswer[] }[];
	}[];
}

export function roundNumber(day: number): number {
	return dayNumber(day, parseDayKey(strings.launch) ?? day);
}

export function backOf(gaveBackMs: number): string {
	if (!Number.isFinite(gaveBackMs) || gaveBackMs <= 0) return '';
	const tenths = Math.round(gaveBackMs / 100);
	return tenths === 0 ? '' : `${tenths / 10}`;
}

export function streakOf(
	history: readonly DayRecord[],
	state: RoundState | null,
	today: number,
): number {
	const days = history.map((r) => r.day);
	if (state !== null) days.push(state.day);
	return streak(days, today);
}

function markOf(bits: number, pick: boolean): Mark | null {
	return bits === MAX_BITS ? 'egg' : pick ? 'pick' : null;
}

function notesOf(slot: Slot, state: RoundState, locked: boolean): Note[] {
	const card = slot.content?.prompts[state.results.length];
	const notes: Note[] = [];
	if (!locked && slot.hinted && card?.hint)
		notes.push({
			kind: 'hint',
			text: strings.play.hint(card.hint.first, card.hint.letters),
		});
	if (slot.last?.kind === 'explain')
		notes.push({
			kind: 'explain',
			text: strings.play.explained(
				slot.last.reason,
				backOf(slot.last.gaveBackMs),
			),
		});
	else if (slot.last?.kind === 'rejected')
		notes.push({
			kind: 'rejected',
			text: strings.play.rejected(slot.last.input),
		});
	const pending = state.live?.pending;
	if (pending?.kind === 'confirm')
		notes.push({ kind: 'ask', text: strings.play.ask(pending.answer.label) });
	return notes;
}

export function promptOf(
	slot: Slot,
	now: Stamp,
	lit: number | null,
): PromptView | null {
	const { state, content } = slot;
	if (state === null || content === null) return null;
	const locked = slot.showing !== null;
	if (state.phase === 'done' && !locked) return null;
	const index = slot.showing ?? state.results.length;
	const card = content.prompts[index];
	if (card === undefined) return null;
	const shown = locked ? state.results[index] : undefined;
	const clock = clockOf(state, now);
	const timer =
		locked || clock.remainingMs === null
			? null
			: { seconds: clock.remainingMs / 1000, total: clock.limitMs / 1000 };
	let lights = 0;
	let result: string | null = null;
	let about: string | null = null;
	let mark: Mark | null = null;
	if (shown?.kind === 'answer') {
		about = content.about(index, shown.id);
		mark = markOf(shown.bits, content.pick(index, shown.id));
		lights = lit === null ? shown.bits : Math.max(0, Math.min(lit, shown.bits));
		result = shown.corrected
			? strings.play.corrected(shown.typed, shown.label, shown.bits)
			: strings.play.result(shown.label, shown.bits);
	} else if (shown?.kind === 'miss') result = strings.play.miss;
	const pending = state.live?.pending;
	return {
		round: slot.round,
		stage: stageOf(bitsShown(state, locked ? lit : null)),
		index,
		of: state.prompts.length,
		text: card.text,
		help: card.help,
		count: card.count,
		timer,
		draft: shown?.typed ?? state.live?.draft ?? '',
		locked,
		lights,
		notes: notesOf(slot, state, locked),
		choices:
			pending?.kind === 'choose'
				? pending.answers.map((a) => ({ id: a.id, label: a.label }))
				: [],
		result,
		about,
		mark,
		last: index === state.prompts.length - 1,
	};
}

export function cardOf(
	slot: Slot,
	history: readonly DayRecord[],
	today: number,
): CardView {
	const { round, status, state, record } = slot;
	const base = {
		round,
		status,
		streak: streakOf(history, status === 'live' ? state : null, today),
	};
	if (status === 'live' && state !== null)
		return {
			...base,
			stage: stageOf(totalOf(state)),
			line: strings.home.live(state.results.length, state.prompts.length),
			action: strings.home.carryOn,
		};
	if (status === 'done' && record !== null)
		return {
			...base,
			stage: stageOf(record.total),
			line: strings.home.done(record.total, MAX_BITS * 6, rankOf(record.total)),
			action: strings.home.see,
		};
	if (status === 'closed' && record !== null)
		return {
			...base,
			stage: stageOf(record.total),
			line: strings.home.closed,
			action: strings.home.see,
		};
	if (status === 'new')
		return {
			...base,
			stage: 3,
			line: strings.home.fresh,
			action: strings.home.play,
		};
	return {
		...base,
		stage: 3,
		line: status === 'unavailable' ? strings.notice.unavailable : '',
		action: null,
	};
}

export function summaryOf(slot: Slot): SummaryView | null {
	const { record, answers } = slot;
	if (record === null) return null;
	return {
		round: slot.round,
		stage: stageOf(record.total),
		total: strings.summary.total(record.total, MAX_BITS * record.bits.length),
		rank: strings.summary.rank(rankOf(record.total)),
		share: shareText({
			name: strings.name,
			number: roundNumber(record.day),
			round: strings.roundName[slot.round],
			bits: record.bits,
			relaxed: record.relaxed ? strings.relaxedMark : null,
		}),
		closed: record.closed,
		list: answers !== null ? 'ready' : slot.listMissing ? 'missing' : 'loading',
		prompts: (answers === null ? [] : record.bits).map((_, i) => {
			const list = answers?.answers[i] ?? [];
			const id = record.ids[i];
			const view = (a: Listed): SummaryAnswer => ({
				label: a.label,
				about: a.about,
				link: a.link,
				mark: markOf(a.bits, a.pick),
			});
			const groups: { bits: number; answers: SummaryAnswer[] }[] = [];
			for (let bits = MAX_BITS; bits >= 1; bits--) {
				const here = list.filter((a) => a.bits === bits).map(view);
				if (here.length > 0) groups.push({ bits, answers: here });
			}
			const mine = list.find((a) => a.id === id);
			const have = record.bits[i] ?? 0;
			const known = answers?.known[i] ?? [];
			const could: { label: string; bits: number }[] = [];
			if (have < MAX_BITS)
				for (const at of [have, have + 1, have + 2]) {
					const wanted = known[at];
					const found =
						wanted === null || wanted === undefined
							? undefined
							: list.find((a) => a.id === wanted);
					if (found !== undefined)
						could.push({ label: found.label, bits: found.bits });
				}
			return {
				text: slot.content?.prompts[i]?.text ?? '',
				count: list.length,
				yours: mine === undefined ? null : view(mine),
				could,
				groups,
			};
		}),
	};
}
