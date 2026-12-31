import {
	normalise,
	unifyApostrophes,
} from '../../../src/core/match/normalise.ts';
import { labelOn, membersOf, type Packed } from '../pack.ts';
import type { Prompt, RarityRow, Tree } from '../types.ts';

const POSSESSIVE = /(?<=[\p{L}\p{N}])'[sS](?![\p{L}\p{N}])/gu;
const WINDOW = 5;
const FUNCTION_WORDS = new Set([
	'the',
	'and',
	'for',
	'not',
	'but',
	'are',
	'was',
	'its',
	'any',
	'all',
	'can',
	'may',
	'has',
	'had',
	'one',
	'out',
	'off',
	'per',
	'via',
	'with',
	'from',
	'that',
	'this',
	'into',
]);
const sizeOf = (text: string) => Array.from(text).length;
const HAS_LETTER = /[\p{L}\p{N}]/u;

type Named = { id: string; label: string };

export interface NameIndex {
	find(key: string, words: string[], forgiven?: boolean): Named | null;
}

function nameForms(name: string): string[][] {
	const plain = unifyApostrophes(name).replace(POSSESSIVE, '');
	return [normalise(name), normalise(plain)]
		.filter((n) => n.key !== '')
		.map((n) => n.tokens);
}

export function nameIndex(
	tree: Tree,
	prompt: Prompt,
	packed: Packed,
	rows: RarityRow[],
): NameIndex {
	const levels = new Map(rows.map((r) => [r.id, r.level]));
	const answers = packed.match.answers;
	const above = (index: number): Named | null => {
		const answer = answers[index];
		if (answer === undefined) return null;
		return (levels.get(answer.id) ?? 1) > 1
			? { id: answer.id, label: answer.label }
			: null;
	};
	const authored = new Map<string, Named>();
	const generated = new Map<string, Named>();
	for (const [map, list] of [
		[authored, packed.match.keys],
		[generated, packed.match.generated],
	] as const) {
		for (const [key, index] of list) {
			const named = above(index);
			if (named !== null && !map.has(key)) map.set(key, named);
		}
	}
	const written = new Map<string, Named>();
	const add = (tokens: string[], named: Named) => {
		if (tokens.length === 1 && sizeOf(tokens.join('')) < 2) return;
		if (tokens.length === 0) return;
		const id = tokens.join(' ');
		if (!written.has(id)) written.set(id, named);
	};
	for (const member of membersOf(tree, prompt)) {
		if ((levels.get(member.id) ?? 1) <= 1) continue;
		const extra = Object.hasOwn(prompt.extra, member.id)
			? (prompt.extra[member.id] ?? [])
			: [];
		const shown = labelOn(prompt, member);
		const named = { id: member.id, label: shown };
		for (const name of [shown, member.label, ...member.aliases, ...extra]) {
			for (const tokens of nameForms(name)) add(tokens, named);
		}
	}
	for (const [index, tokens] of packed.match.forms) {
		const named = above(index);
		if (named !== null && tokens.length > 1) add(tokens, named);
	}
	return {
		find(key, words, forgiven = false) {
			const named = written.get(words.join(' '));
			if (named !== undefined) return named;
			if (key === '') return null;
			return (
				authored.get(key) ?? (forgiven ? null : generated.get(key)) ?? null
			);
		},
	};
}

function wordsOf(text: string): {
	tokens: string[];
	at: number[];
	words: string[];
} {
	const whole = normalise(text).tokens;
	const words = text.split(/\s+/).filter((w) => w !== '');
	const tokens: string[] = [];
	const at: number[] = [];
	words.forEach((word, i) => {
		for (const token of normalise(word).tokens) {
			tokens.push(token);
			at.push(i);
		}
	});
	if (tokens.join(' ') === whole.join(' ')) return { tokens, at, words };
	return { tokens: whole, at: whole.map((_, i) => i), words: whole };
}

const joinable = (run: string[]) =>
	run.every((t) => sizeOf(t) >= 3 && !FUNCTION_WORDS.has(t));

export function shownName(
	text: string,
	index: NameIndex,
	plain: boolean,
): { label: string; words: string } | null {
	const { tokens, at, words } = wordsOf(text);
	for (let i = 0; i < tokens.length; i++) {
		for (let n = tokens.length - i; n >= 1; n--) {
			const run = tokens.slice(i, i + n);
			const first = at[i] ?? 0;
			const last = at[i + n - 1] ?? 0;
			if (plain && n === 1 && HAS_LETTER.test(words[first] ?? '')) {
				continue;
			}
			const byKey =
				n <= WINDOW && sizeOf(run.join('')) >= 2 && (n === 1 || joinable(run));
			const tail = run[n - 1] ?? '';
			const forgiven =
				sizeOf(tail) >= 5 && tail.endsWith('s')
					? [...run.slice(0, -1), tail.slice(0, -1)]
					: null;
			const named =
				index.find(byKey ? run.join('') : '', run) ??
				(forgiven === null
					? null
					: index.find(byKey ? forgiven.join('') : '', forgiven, true));
			if (named !== null) {
				const whole = words.slice(first, last + 1).join(' ');
				const span = whole.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
				return { label: named.label, words: span === '' ? whole : span };
			}
		}
	}
	return null;
}
