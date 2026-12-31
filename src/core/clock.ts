import type { Round } from './types.ts';

export interface Stamp {
	wall: number;
	mono: number;
	session: string;
}

export interface Timer {
	anchor: Stamp;
	base: number;
}

export const LIMIT_MS: Record<Round, number> = {
	standard: 45_000,
	hard: 30_000,
};
export const GIVE_BACK_MS = 3000;
export const HINT_AT_MS = 25_000;
export const SAVE_EVERY_MS = 1000;

const READ_BASE_MS = 2000;
const READ_PER_WORD_MS = 250;
const READ_MAX_MS = 7000;

export function startTimer(at: Stamp): Timer {
	return { anchor: at, base: 0 };
}

function gap(later: number, earlier: number): number {
	const diff = later - earlier;
	return Number.isFinite(diff) && diff > 0 ? diff : 0;
}

export function elapsedMs(timer: Timer, now: Stamp): number {
	const wall = gap(now.wall, timer.anchor.wall);
	const mono =
		now.session === timer.anchor.session ? gap(now.mono, timer.anchor.mono) : 0;
	return timer.base + Math.max(wall, mono);
}

export function repin(timer: Timer, now: Stamp): Timer {
	return { anchor: now, base: elapsedMs(timer, now) };
}

export function readBeatMs(words: number): number {
	const count = Math.max(0, words);
	return Math.min(READ_MAX_MS, READ_BASE_MS + READ_PER_WORD_MS * count);
}

export function countWords(text: string): number {
	return text.split(/\s+/).filter((word) => word !== '').length;
}
