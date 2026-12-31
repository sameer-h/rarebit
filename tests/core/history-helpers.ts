import type { DayRecord } from '../../src/core/history.ts';

export const record = (
	day: number,
	bits: number[],
	over: Partial<DayRecord> = {},
): DayRecord => ({
	day,
	total: bits.reduce((a, b) => a + b, 0),
	bits,
	ids: bits.map((b, i) => (b === 0 ? null : `a${i}`)),
	corrected: bits.map(() => false),
	relaxed: false,
	closed: false,
	...over,
});
