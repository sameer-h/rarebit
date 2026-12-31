import type { CompiledPrompt } from '../core/match/compile.ts';
import type { Round } from '../core/types.ts';
import type { Listed, PromptCard } from '../ports/content.ts';

export interface PlayFile {
	v: 1;
	day: string;
	round: Round;
	prompts: {
		card: PromptCard;
		match: CompiledPrompt;
		about: Record<string, string>;
		picks: string[];
	}[];
}

export interface RevealFile {
	v: 1;
	day: string;
	round: Round;
	prompts: { id: string; answers: Listed[]; known: (string | null)[] }[];
}

function record(value: unknown): Record<string, unknown> | null {
	return typeof value === 'object' && value !== null && !Array.isArray(value)
		? (value as Record<string, unknown>)
		: null;
}

function whole(value: unknown): value is number {
	return typeof value === 'number' && Number.isInteger(value);
}

function strings(value: unknown): boolean {
	return Array.isArray(value) && value.every((s) => typeof s === 'string');
}

function stringOrNull(value: unknown): boolean {
	return value === null || typeof value === 'string';
}

const PROMPTS = 6;

function top(value: unknown, day: string, round: Round) {
	const file = record(value);
	if (
		file === null ||
		file.v !== 1 ||
		file.day !== day ||
		file.round !== round ||
		!Array.isArray(file.prompts) ||
		file.prompts.length !== PROMPTS
	) {
		return null;
	}
	return file.prompts as unknown[];
}

function cardOk(value: unknown): boolean {
	const card = record(value);
	if (card === null) return false;
	const hint = record(card.hint);
	return (
		typeof card.id === 'string' &&
		typeof card.text === 'string' &&
		whole(card.words) &&
		whole(card.count) &&
		stringOrNull(card.help) &&
		(card.hint === null ||
			(hint !== null && typeof hint.first === 'string' && whole(hint.letters)))
	);
}

function list(value: unknown, each: (item: unknown) => boolean): boolean {
	return Array.isArray(value) && value.every(each);
}

function index(value: unknown, size: number): boolean {
	return whole(value) && value >= 0 && value < size;
}

function pairs(value: unknown, size: number): boolean {
	return list(
		value,
		(item) =>
			Array.isArray(item) &&
			item.length === 2 &&
			typeof item[0] === 'string' &&
			index(item[1], size),
	);
}

function matchOk(value: unknown, card: Record<string, unknown>): boolean {
	const match = record(value);
	if (
		match === null ||
		match.v !== 1 ||
		match.id !== card.id ||
		typeof match.typos !== 'boolean' ||
		!Array.isArray(match.answers) ||
		!Array.isArray(match.invalid)
	) {
		return false;
	}
	const ids = new Set<unknown>();
	const answersOk = match.answers.every((item) => {
		const a = record(item);
		if (
			a === null ||
			typeof a.id !== 'string' ||
			typeof a.label !== 'string' ||
			!whole(a.bits) ||
			a.bits < 1 ||
			a.bits > 8 ||
			(Object.hasOwn(a, 'exact') && a.exact !== true) ||
			ids.has(a.id)
		) {
			return false;
		}
		ids.add(a.id);
		return true;
	});
	const answers = match.answers.length;
	const invalid = match.invalid.length;
	return (
		answersOk &&
		card.count === answers &&
		pairs(match.keys, answers) &&
		pairs(match.generated, answers) &&
		pairs(match.invalidKeys, invalid) &&
		list(
			match.forms,
			(item) =>
				Array.isArray(item) &&
				item.length === 2 &&
				index(item[0], answers) &&
				strings(item[1]),
		) &&
		list(match.invalid, (item) => {
			const w = record(item);
			return (
				w !== null &&
				typeof w.id === 'string' &&
				typeof w.reason === 'string' &&
				typeof w.duringPlay === 'boolean'
			);
		}) &&
		strings(match.blocked) &&
		strings(match.affixes)
	);
}

function aboutOk(value: unknown): boolean {
	const about = record(value);
	return (
		about !== null && Object.values(about).every((s) => typeof s === 'string')
	);
}

export function isPlayFile(
	value: unknown,
	day: string,
	round: Round,
): value is PlayFile {
	const prompts = top(value, day, round);
	if (prompts === null) return false;
	return prompts.every((item) => {
		const p = record(item);
		return (
			p !== null &&
			cardOk(p.card) &&
			matchOk(p.match, record(p.card) ?? {}) &&
			aboutOk(p.about) &&
			strings(p.picks)
		);
	});
}

function listedOk(value: unknown): boolean {
	const a = record(value);
	return (
		a !== null &&
		typeof a.id === 'string' &&
		typeof a.label === 'string' &&
		whole(a.bits) &&
		a.bits >= 1 &&
		a.bits <= 8 &&
		stringOrNull(a.about) &&
		(a.link === null ||
			(typeof a.link === 'string' && a.link.startsWith('https://'))) &&
		typeof a.pick === 'boolean'
	);
}

export function isRevealFile(
	value: unknown,
	day: string,
	round: Round,
): value is RevealFile {
	const prompts = top(value, day, round);
	if (prompts === null) return false;
	return prompts.every((item) => {
		const p = record(item);
		return (
			p !== null &&
			typeof p.id === 'string' &&
			Array.isArray(p.known) &&
			p.known.length === 7 &&
			p.known.every(stringOrNull) &&
			Array.isArray(p.answers) &&
			p.answers.every(listedOk)
		);
	});
}
