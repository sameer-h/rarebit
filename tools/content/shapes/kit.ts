import { parseDayKey } from '../../../src/core/day.ts';
import type { Problem } from '../tree.ts';

export interface Ctx {
	file: string;
	problems: Problem[];
}
export type Rec = Record<string, unknown>;
export type Check<T> = (c: Ctx, v: unknown, at: string) => T;

export const ID = /^(?=.{1,48}$)[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const MONTH = /^\d{4}-(?:0[1-9]|1[0-2])$/;

export function isRec(v: unknown): v is Rec {
	return typeof v === 'object' && v !== null && !Array.isArray(v);
}

export function isOf<T extends string>(
	options: readonly T[],
	v: unknown,
): v is T {
	return options.some((o) => o === v);
}

export function size(text: string): number {
	return Array.from(text).length;
}

export function orList(words: readonly string[]): string {
	const head = words.slice(0, -1).join(', ');
	return head === '' ? words.join('') : `${head} or ${words.at(-1)}`;
}

export function sub(base: string, key: string): string {
	return base === '' ? key : `${base}.${key}`;
}

export function item(base: string, i: number): string {
	return `${base}[${i}]`;
}

export function bad(c: Ctx, at: string, message: string): void {
	c.problems.push({ file: c.file, at, message });
}

export function keys(
	c: Ctx,
	v: unknown,
	at: string,
	required: readonly string[],
	optional: readonly string[] = [],
): Rec {
	if (v === undefined) return {};
	if (!isRec(v)) {
		bad(c, at, 'must be an object');
		return {};
	}
	for (const key of Object.keys(v)) {
		if (!required.includes(key) && !optional.includes(key)) {
			bad(c, sub(at, key), `unknown key ${key}`);
		}
	}
	for (const key of required) {
		if (!Object.hasOwn(v, key)) bad(c, sub(at, key), 'missing');
	}
	return v;
}

export const str: Check<string> = (c, v, at) => {
	if (v === undefined) return '';
	if (typeof v === 'string' && v !== '') return v;
	bad(c, at, 'must be a non-empty string');
	return '';
};

export const anyStr: Check<string> = (c, v, at) => {
	if (v === undefined) return '';
	if (typeof v === 'string') return v;
	bad(c, at, 'must be a string');
	return '';
};

export const flag: Check<boolean> = (c, v, at) => {
	if (v === undefined) return false;
	if (typeof v === 'boolean') return v;
	bad(c, at, 'must be true or false');
	return false;
};

export function matching(re: RegExp, message: string): Check<string> {
	return (c, v, at) => {
		if (v === undefined) return '';
		if (typeof v === 'string' && re.test(v)) return v;
		bad(c, at, message);
		return '';
	};
}

export const idOf = matching(
	ID,
	'must be an id: lowercase letters and digits joined by single hyphens, at most 48 characters',
);
export const month = matching(MONTH, 'must be a month like 2026-12');
export const https = matching(/^https:\/\//, 'must begin with https://');

export const date: Check<string> = (c, v, at) => {
	if (v === undefined) return '';
	if (typeof v === 'string' && parseDayKey(v) !== null) return v;
	bad(c, at, 'must be a date like 2026-12-18');
	return '';
};

export function limited(max: number): Check<string> {
	return (c, v, at) => {
		if (v === undefined) return '';
		if (typeof v === 'string' && size(v) >= 1 && size(v) <= max) return v;
		bad(c, at, `must be 1 to ${max} characters`);
		return '';
	};
}

export const labelOf: Check<string> = (c, v, at) => {
	const text = limited(60)(c, v, at);
	if (text !== '' && text !== text.trim()) {
		bad(c, at, 'must not start or end with a space');
	}
	return text;
};

export function whole(min?: number, max?: number): Check<number> {
	return (c, v, at) => {
		if (v === undefined) return 0;
		const inside =
			typeof v === 'number' &&
			Number.isInteger(v) &&
			(min === undefined || v >= min) &&
			(max === undefined || v <= max);
		if (inside) return v;
		const range =
			min !== undefined && max !== undefined
				? ` from ${min} to ${max}`
				: min !== undefined
					? ` of at least ${min}`
					: '';
		bad(c, at, `must be a whole number${range}`);
		return 0;
	};
}

export function num(min: number, max?: number): Check<number> {
	return (c, v, at) => {
		if (v === undefined) return 0;
		const inside =
			typeof v === 'number' &&
			Number.isFinite(v) &&
			v >= min &&
			(max === undefined || v <= max);
		if (inside) return v;
		bad(
			c,
			at,
			max === undefined
				? `must be a number of at least ${min}`
				: `must be a number from ${min} to ${max}`,
		);
		return 0;
	};
}

export function oneOf<T extends string>(
	options: readonly [T, ...T[]],
): Check<T> {
	return (c, v, at) => {
		if (v === undefined) return options[0];
		if (isOf(options, v)) return v;
		bad(c, at, `must be ${orList(options)}`);
		return options[0];
	};
}

export function list<T>(
	c: Ctx,
	v: unknown,
	at: string,
	f: Check<T>,
	min = 0,
): T[] {
	if (v === undefined) return [];
	if (!Array.isArray(v)) {
		bad(c, at, 'must be a list');
		return [];
	}
	if (v.length < min) bad(c, at, 'must not be empty');
	return v.map((x: unknown, i) => f(c, x, item(at, i)));
}

export function table<T>(
	c: Ctx,
	v: unknown,
	at: string,
	f: Check<T>,
	idKeys = true,
): Record<string, T> {
	if (v === undefined) return {};
	if (!isRec(v)) {
		bad(c, at, 'must be an object');
		return {};
	}
	return Object.fromEntries(
		Object.entries(v).map(([k, x]) => {
			if (idKeys) idOf(c, k, sub(at, k));
			return [k, f(c, x, sub(at, k))];
		}),
	);
}

export function noRepeats(
	c: Ctx,
	values: readonly string[],
	place: (i: number) => string,
	message = 'repeats an earlier entry',
): void {
	values.forEach((x, i) => {
		if (x !== '' && values.indexOf(x) < i) bad(c, place(i), message);
	});
}

export function strings(c: Ctx, v: unknown, at: string, min = 0): string[] {
	const found = list(c, v, at, str, min);
	noRepeats(c, found, (i) => item(at, i));
	return found;
}

export function atMost(
	c: Ctx,
	found: readonly unknown[],
	at: string,
	n: number,
): void {
	if (found.length > n) bad(c, at, `must hold at most ${n}`);
}

export function named(c: Ctx, v: unknown, at: string, name: string): string {
	const before = c.problems.length;
	const id = idOf(c, v, at);
	if (v !== undefined && c.problems.length === before && id !== name) {
		bad(c, at, `must equal the file name (${name})`);
	}
	return id;
}
