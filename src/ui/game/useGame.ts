import { useSyncExternalStore } from 'react';
import { dayIndex } from '../../core/day.ts';
import { roundKeys } from '../../core/save.ts';
import { ROUNDS, type Round } from '../../core/types.ts';
import { createGame, type Game, type Slot } from '../../game/session.ts';
import type { Clock } from '../../ports/clock.ts';
import { browserClock, browserDaily, browserStore } from './browser.ts';
import { gameContent } from './dailyRoot.ts';
import { claim, fenced, holds, ownerKey } from './owner.ts';
import { onPhone } from './seen.ts';
import { keepFresh, takeTurns } from './turns.ts';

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
	const reload = () => window.location.reload();
	const lost =
		round === null
			? () => {}
			: takeTurns({
					doc: document,
					win: window,
					phone: onPhone,
					holding,
					age: () => performance.now(),
					later: (run, ms) => window.setTimeout(run, ms),
					reload,
					home: () => window.location.replace('/'),
				});
	const made = createGame({
		store: round === null ? raw : fenced(raw, roundKeys(round), holding, lost),
		clock: getClock(),
		content: gameContent(browserDaily()),
		today: () => dayIndex(new Date()),
	});
	const opened = made.open();
	if (round === null)
		keepFresh({
			doc: document,
			win: window,
			opened,
			mark: () => {
				try {
					return ROUNDS.flatMap(roundKeys)
						.map((key) => raw.getItem(key) ?? '')
						.join('\n');
				} catch {
					return null;
				}
			},
			reload,
		});
	else
		window.addEventListener('storage', (e) => {
			if (e.key === ownerKey(round)) lost();
		});
	document.addEventListener('visibilitychange', () => {
		if (document.visibilityState !== 'hidden' && made.stale()) reload();
	});
	window.addEventListener('pageshow', (e) => {
		if (e.persisted) reload();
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
