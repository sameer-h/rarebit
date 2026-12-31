import { useSyncExternalStore } from 'react';
import { dayIndex } from '../../core/day.ts';
import { roundKeys } from '../../core/save.ts';
import { ROUNDS, type Round } from '../../core/types.ts';
import { createGame, type Game, type Slot } from '../../game/session.ts';
import type { Clock } from '../../ports/clock.ts';
import { browserClock, browserDaily, browserStore } from './browser.ts';
import { gameContent } from './dailyRoot.ts';
import { claim, fenced, holds, ownerKey } from './owner.ts';

let game: Game | null = null;
let clock: Clock | null = null;
let owned: Round | null = null;
let claimed = false;
const pageId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;

export function ownRound(round: Round): void {
	if (owned !== null || game !== null) return;
	owned = round;
	claimed = claim(browserStore(), round, pageId);
}

export function getClock(): Clock {
	clock ??= browserClock();
	return clock;
}

function make(): Game {
	const raw = browserStore();
	const round = owned;
	const holding = () => round === null || !claimed || holds(raw, round, pageId);
	let left = false;
	const leave = () => {
		if (left) return;
		left = true;
		window.location.replace('/');
	};
	const made = createGame({
		store:
			round === null
				? raw
				: fenced(raw, roundKeys(round), holding, () => {
						if (document.visibilityState === 'visible') leave();
					}),
		clock: getClock(),
		content: gameContent(browserDaily()),
		today: () => dayIndex(new Date()),
	});
	void made.open();
	const mark = (): string | null => {
		try {
			return ROUNDS.flatMap(roundKeys)
				.map((key) => raw.getItem(key) ?? '')
				.join('\n');
		} catch {
			return null;
		}
	};
	let remembered: string | null = null;
	if (round !== null) {
		window.addEventListener('storage', (e) => {
			if (
				e.key === ownerKey(round) &&
				e.newValue !== null &&
				e.newValue !== pageId &&
				document.visibilityState === 'visible'
			)
				leave();
		});
	}
	document.addEventListener('visibilitychange', () => {
		if (document.visibilityState === 'hidden') {
			if (round === null) remembered = mark();
			return;
		}
		if (
			made.stale() ||
			!holding() ||
			(round === null && remembered !== null && mark() !== remembered)
		)
			window.location.reload();
	});
	window.addEventListener('pageshow', (e) => {
		if (e.persisted) window.location.reload();
	});
	return made;
}

export function getGame(): Game {
	game ??= make();
	return game;
}

export function useSlot(round: Round): Slot {
	const current = getGame();
	return useSyncExternalStore(current.subscribe, () => current.slot(round));
}

export function useError(): string | null {
	const current = getGame();
	return useSyncExternalStore(current.subscribe, () => current.error);
}
