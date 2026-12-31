import type { Round, Stage } from '../core/types.ts';
import { cell } from './math.ts';

export const FULL = 5;
export const FLAT = 6;

const LOOKS: Record<Round, readonly [number, number, number, number]> = {
	standard: [0, 1, 2, FULL],
	hard: [3, 4, 2, FULL],
};

export function lookOf(round: Round, stage: Stage): number {
	return LOOKS[round][stage];
}

export const EDGE4: readonly number[] = Array.from({ length: 16 }, (_, b) =>
	Math.round(((2 * b - 15) * 11) / 4),
);

export interface Circle {
	x: number;
	y: number;
	r4: number;
	inside: number;
}

export function inCircle(c: Circle, x: number, y: number): boolean {
	if (c.r4 <= 0) return false;
	const r = c.r4 - (EDGE4[cell(x, y)] ?? 0);
	if (r <= 0) return false;
	const dx = x - c.x;
	const dy = y - c.y;
	return 400 * dx * dx + 576 * dy * dy < 25 * r * r;
}
