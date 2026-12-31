import type { Stamp } from '../core/clock.ts';

export interface Clock {
	now(): Stamp;
}
