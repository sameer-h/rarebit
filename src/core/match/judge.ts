import type { CompiledPrompt } from './compile.ts';
import { allowedEdits, digitRuns, osaDistance } from './distance.ts';
import { normalise } from './normalise.ts';

export interface Candidate {
	id: string;
	label: string;
	bits: number;
}
export type Verdict =
	| { kind: 'accept'; answer: Candidate; via: 'exact' | 'stripped' }
	| {
			kind: 'confirm';
			answer: Candidate;
			via: 'plural' | 'typo' | 'contained' | 'partial';
	  }
	| { kind: 'ambiguous'; answers: Candidate[]; via: 'contained' | 'typo' }
	| { kind: 'invalid'; id: string; reason: string; duringPlay: boolean }
	| {
			kind: 'reject';
			why: 'empty' | 'too-long' | 'blocked' | 'too-many' | 'no-match';
	  };

interface KeyInfo {
	key: string;
	answer: number;
	length: number;
	runs: string;
	first: string;
	allowed: 0 | 1 | 2;
}

const MAX_INPUT = 60;
const ARTICLES = ['a', 'an', 'the'];

function variantsOf(tokens: string[], strippable: Set<string>): string[][] {
	const out: { i: number; j: number; tokens: string[] }[] = [];
	for (let i = 0; i < tokens.length; i++) {
		if (i > 0 && !strippable.has(tokens[i - 1] ?? '')) break;
		for (let j = 0; i + j < tokens.length; j++) {
			if (j > 0 && !strippable.has(tokens[tokens.length - j] ?? '')) break;
			if (i + j === 0 || tokens.length - i - j < 1) continue;
			out.push({ i, j, tokens: tokens.slice(i, tokens.length - j) });
		}
	}
	out.sort((a, b) => a.i + a.j - (b.i + b.j) || b.i - a.i);
	return out.map((v) => v.tokens);
}

function holdsInOrder(form: string[], core: string[]): boolean {
	let at = 0;
	for (const token of form) if (token === core[at]) at++;
	return at === core.length;
}

const chars = (text: string) => Array.from(text).length;

export function createMatcher(
	prompt: CompiledPrompt,
): (input: string) => Verdict {
	const candidates: Candidate[] = prompt.answers.map((a) => ({
		id: a.id,
		label: a.label,
		bits: a.bits,
	}));
	const candidate = (index: number): Candidate =>
		candidates[index] ?? { id: '', label: '', bits: 1 };
	const refuses = (index: number) => prompt.answers[index]?.exact === true;

	const authored = new Map<string, number>();
	for (const [key, answer] of prompt.keys)
		if (!authored.has(key)) authored.set(key, answer);
	const answerKeys = new Map<string, number>(authored);
	for (const [key, answer] of prompt.generated)
		if (!answerKeys.has(key)) answerKeys.set(key, answer);
	const wrong = new Map<string, number>();
	for (const [key, index] of prompt.invalidKeys)
		if (!wrong.has(key)) wrong.set(key, index);
	const blocked = new Set(prompt.blocked);
	const strippable = new Set([...ARTICLES, ...prompt.affixes]);

	const typoKeys: KeyInfo[] = [];
	if (prompt.typos)
		for (const [key, answer] of answerKeys) {
			if (refuses(answer)) continue;
			const length = chars(key);
			const allowed = allowedEdits(length);
			if (allowed === 0) continue;
			typoKeys.push({
				key,
				answer,
				length,
				runs: digitRuns(key),
				first: Array.from(key)[0] ?? '',
				allowed,
			});
		}

	const forms = prompt.forms.map(([answer, tokens]) => ({
		answer,
		tokens,
		size: tokens.join('').length,
	}));

	return (raw: string): Verdict => {
		const text = raw.trim();
		if (chars(text) > MAX_INPUT) return { kind: 'reject', why: 'too-long' };
		const { tokens, key, joins } = normalise(text);
		if (tokens.length === 0) return { kind: 'reject', why: 'empty' };

		const exact = answerKeys.get(key);
		if (exact !== undefined)
			return { kind: 'accept', answer: candidate(exact), via: 'exact' };
		const asInvalid = (index: number): Verdict => {
			const entry = prompt.invalid[index];
			return {
				kind: 'invalid',
				id: entry?.id ?? '',
				reason: entry?.reason ?? '',
				duringPlay: entry?.duringPlay ?? true,
			};
		};
		const wrongFull = wrong.get(key);
		if (wrongFull !== undefined) return asInvalid(wrongFull);
		if (blocked.has(key)) return { kind: 'reject', why: 'blocked' };

		const variants = variantsOf(tokens, strippable);
		const variantKeys = variants.map((v) => v.join(''));
		const owners = new Set<number>();
		for (const k of variantKeys) {
			const owner = answerKeys.get(k);
			if (owner !== undefined) owners.add(owner);
		}
		if (owners.size === 1) {
			const [only] = owners;
			if (only !== undefined)
				return { kind: 'accept', answer: candidate(only), via: 'stripped' };
		}
		if (owners.size === 0) {
			for (const k of variantKeys) {
				const index = wrong.get(k);
				if (index !== undefined) return asInvalid(index);
			}
			for (const k of variantKeys)
				if (blocked.has(k)) return { kind: 'reject', why: 'blocked' };
		}

		const formKeys = [key, ...variantKeys];
		for (const form of formKeys)
			for (const suffix of ['s', 'es']) {
				if (!form.endsWith(suffix)) continue;
				const rest = form.slice(0, -suffix.length);
				if (chars(rest) < 4) continue;
				const owner = answerKeys.get(rest);
				if (owner !== undefined)
					return { kind: 'confirm', answer: candidate(owner), via: 'plural' };
			}

		let remembered: number | undefined;
		const spans: {
			start: number;
			end: number;
			size: number;
			answer: number;
		}[] = [];
		for (let start = 0; start < tokens.length; start++) {
			if (joins.includes(start)) continue;
			let joined = '';
			for (let end = start; end < tokens.length; end++) {
				joined += tokens[end] ?? '';
				if (joins.includes(end)) continue;
				const owner = authored.get(joined);
				if (owner !== undefined)
					spans.push({ start, end, size: chars(joined), answer: owner });
			}
		}
		spans.sort((a, b) => b.size - a.size || a.start - b.start);
		const taken: typeof spans = [];
		for (const span of spans)
			if (!taken.some((t) => span.start <= t.end && t.start <= span.end))
				taken.push(span);
		const covered = taken.reduce((sum, s) => sum + s.size, 0);
		if (taken.length > 0 && covered * 2 >= chars(key)) {
			const distinct: number[] = [];
			for (const span of taken.toSorted((a, b) => a.start - b.start))
				if (!distinct.includes(span.answer)) distinct.push(span.answer);
			if (distinct.length >= 4) return { kind: 'reject', why: 'too-many' };
			if (distinct.length >= 2)
				return {
					kind: 'ambiguous',
					answers: distinct.map(candidate),
					via: 'contained',
				};
			remembered = distinct[0];
		}

		if (prompt.typos) {
			let best = Number.POSITIVE_INFINITY;
			let found: { info: KeyInfo; first: string }[] = [];
			for (const form of formKeys) {
				const length = chars(form);
				if (length < 4) continue;
				const runs = digitRuns(form);
				const first = Array.from(form)[0] ?? '';
				for (const info of typoKeys) {
					if (Math.abs(info.length - length) > info.allowed) continue;
					if (info.runs !== runs) continue;
					const distance = osaDistance(form, info.key, info.allowed);
					if (distance < 1 || distance > info.allowed) continue;
					if (distance < best) {
						best = distance;
						found = [];
					}
					if (distance === best) found.push({ info, first });
				}
			}
			const answers = new Set<number>();
			for (const hit of found)
				if (hit.info.first === hit.first) answers.add(hit.info.answer);
			const ordered = [...answers].sort((a, b) => a - b);
			const [only] = ordered;
			if (ordered.length === 1 && only !== undefined)
				return { kind: 'confirm', answer: candidate(only), via: 'typo' };
			if (ordered.length >= 2 && ordered.length <= 3)
				return {
					kind: 'ambiguous',
					answers: ordered.map(candidate),
					via: 'typo',
				};
			if (ordered.length >= 4) return { kind: 'reject', why: 'too-many' };
		}

		let first = 0;
		let last = tokens.length;
		while (first < last && strippable.has(tokens[first] ?? '')) first++;
		while (last > first && strippable.has(tokens[last - 1] ?? '')) last--;
		const core = tokens.slice(first, last);
		let partial: number | undefined;
		if (core.length > 0) {
			const coreSize = core.join('').length;
			const holders = new Set<number>();
			const roomy = new Set<number>();
			for (const form of forms) {
				if (form.tokens.length <= core.length) continue;
				if (!holdsInOrder(form.tokens, core)) continue;
				holders.add(form.answer);
				if (coreSize * 2 >= form.size) roomy.add(form.answer);
			}
			const [only] = holders;
			if (holders.size === 1 && only !== undefined && roomy.has(only))
				partial = only;
		}
		const named = new Set<number>();
		if (remembered !== undefined) named.add(remembered);
		if (partial !== undefined) named.add(partial);
		const [chosen] = named;
		if (named.size === 1 && chosen !== undefined)
			return {
				kind: 'confirm',
				answer: candidate(chosen),
				via: chosen === remembered ? 'contained' : 'partial',
			};

		return { kind: 'reject', why: 'no-match' };
	};
}
