import { digitRuns, osaDistance } from './distance.ts';
import { normalise, unifyApostrophes } from './normalise.ts';

export interface AnswerSource {
	id: string;
	label: string;
	aliases?: string[];
	bits: number;
	exact?: boolean;
}
export interface InvalidSource {
	id: string;
	forms: string[];
	reason: string;
	duringPlay?: boolean;
}
export interface PromptSource {
	id: string;
	answers: AnswerSource[];
	affixes?: string[];
	invalid?: InvalidSource[];
	blocked?: string[];
	typos?: boolean;
}
export interface CompiledPrompt {
	v: 1;
	id: string;
	answers: { id: string; label: string; bits: number; exact?: true }[];
	keys: [string, number][];
	generated: [string, number][];
	forms: [number, string[]][];
	invalid: { id: string; reason: string; duringPlay: boolean }[];
	invalidKeys: [string, number][];
	blocked: string[];
	affixes: string[];
	typos: boolean;
}
export interface CompileReport {
	dropped: {
		key: string;
		answers: string[];
		why:
			| 'equals an authored key'
			| 'generated for two answers'
			| 'equals a known wrong form'
			| 'equals a blocked term';
	}[];
	near: { a: string; b: string; keys: [string, string] }[];
}

export class CompileError extends Error {
	problems: string[];
	constructor(problems: string[]) {
		super(`Prompt does not compile:\n${problems.join('\n')}`);
		this.name = 'CompileError';
		this.problems = problems;
	}
}

const POSSESSIVE = /(?<=[\p{L}\p{N}])'[sS](?![\p{L}\p{N}])/gu;

function authoredForms(text: string): string[] {
	const plain = unifyApostrophes(text).replace(POSSESSIVE, '');
	return plain === unifyApostrophes(text) ? [text] : [text, plain];
}

function trimAffixes(tokens: string[], affixTokens: Set<string>): string[] {
	let start = 0;
	let end = tokens.length;
	while (end - start > 1 && affixTokens.has(tokens[start] ?? '')) start++;
	while (end - start > 1 && affixTokens.has(tokens[end - 1] ?? '')) end--;
	return tokens.slice(start, end);
}

function generateFrom(tokens: string[], affixTokens: Set<string>): Set<string> {
	const seen = new Map<string, string[]>();
	const queue = [tokens];
	seen.set(tokens.join(' '), tokens);
	const visit = (next: string[]) => {
		const id = next.join(' ');
		if (seen.has(id)) return;
		seen.set(id, next);
		queue.push(next);
	};
	while (queue.length > 0) {
		const current = queue.shift() ?? [];
		if (current.length > 1) {
			if (affixTokens.has(current[0] ?? '')) visit(current.slice(1));
			if (affixTokens.has(current[current.length - 1] ?? ''))
				visit(current.slice(0, -1));
		}
		const last = current[current.length - 1] ?? '';
		for (const affix of affixTokens)
			if (last.length > affix.length && last.endsWith(affix))
				visit([...current.slice(0, -1), last.slice(0, -affix.length)]);
	}
	const own = tokens.join('');
	const keys = new Set<string>();
	for (const result of seen.values()) {
		const key = result.join('');
		if (key !== own && Array.from(key).length >= 3) keys.add(key);
	}
	return keys;
}

function nearPairs(
	keys: [string, number][],
	answers: { id: string }[],
): CompileReport['near'] {
	const buckets = new Map<string, number[]>();
	const lengths = keys.map(([key]) => Array.from(key).length);
	const runs = keys.map(([key]) => digitRuns(key));
	keys.forEach((_, i) => {
		const id = `${runs[i]}|${lengths[i]}`;
		const list = buckets.get(id);
		if (list) list.push(i);
		else buckets.set(id, [i]);
	});
	const near: CompileReport['near'] = [];
	keys.forEach(([key, owner], i) => {
		const length = lengths[i] ?? 0;
		const candidates: number[] = [];
		for (const l of [length - 1, length, length + 1])
			for (const j of buckets.get(`${runs[i]}|${l}`) ?? [])
				if (j > i) candidates.push(j);
		candidates.sort((a, b) => a - b);
		for (const j of candidates) {
			const other = keys[j];
			if (!other || other[1] === owner) continue;
			if (osaDistance(key, other[0], 1) <= 1)
				near.push({
					a: answers[owner]?.id ?? '',
					b: answers[other[1]]?.id ?? '',
					keys: [key, other[0]],
				});
		}
	});
	return near;
}

export function compilePrompt(source: PromptSource): {
	prompt: CompiledPrompt;
	report: CompileReport;
} {
	const problems: string[] = [];
	const affixTokens = new Set<string>();
	for (const affix of source.affixes ?? [])
		for (const token of normalise(affix).tokens) affixTokens.add(token);
	if (source.answers.length === 0) problems.push('no answers');

	const ids = new Set<string>();
	source.answers.forEach((answer) => {
		if (ids.has(answer.id)) problems.push(`repeated answer id ${answer.id}`);
		ids.add(answer.id);
		if (!Number.isInteger(answer.bits) || answer.bits < 1 || answer.bits > 8)
			problems.push(`answer ${answer.id} has bits ${answer.bits}`);
	});

	const authored = new Map<string, number>();
	const keys: [string, number][] = [];
	const forms: [number, string[]][] = [];
	source.answers.forEach((answer, index) => {
		const formSeen = new Set<string>();
		const texts = [answer.label, ...(answer.aliases ?? [])].flatMap(
			authoredForms,
		);
		for (const text of texts) {
			const { tokens, key } = normalise(text);
			if (key === '') {
				problems.push(
					`answer ${answer.id} has a form with an empty key: ${text}`,
				);
				continue;
			}
			const owner = authored.get(key);
			if (owner === undefined) {
				authored.set(key, index);
				keys.push([key, index]);
			} else if (owner !== index) {
				problems.push(
					`key ${key} belongs to both ${source.answers[owner]?.id} and ${answer.id}`,
				);
			}
			const trimmed = trimAffixes(tokens, affixTokens);
			const id = trimmed.join(' ');
			if (!formSeen.has(id)) {
				formSeen.add(id);
				forms.push([index, trimmed]);
			}
		}
	});

	const wrong = new Set<string>();
	const invalidKeys: [string, number][] = [];
	(source.invalid ?? []).forEach((entry, index) => {
		for (const form of entry.forms) {
			const key = normalise(form).key;
			if (key === '') {
				problems.push(
					`known wrong form of ${entry.id} has an empty key: ${form}`,
				);
				continue;
			}
			if (authored.has(key))
				problems.push(`known wrong form ${key} equals an authored key`);
			if (!invalidKeys.some(([k, i]) => k === key && i === index))
				invalidKeys.push([key, index]);
			wrong.add(key);
		}
	});
	const blocked: string[] = [];
	for (const term of source.blocked ?? []) {
		const key = normalise(term).key;
		if (key === '') {
			problems.push(`blocked term has an empty key: ${term}`);
			continue;
		}
		if (authored.has(key))
			problems.push(`blocked term ${key} equals an authored key`);
		if (!blocked.includes(key)) blocked.push(key);
	}

	if (problems.length > 0) throw new CompileError(problems);

	const dropped: CompileReport['dropped'] = [];
	const idOf = (index: number) => source.answers[index]?.id ?? '';
	const candidates = new Map<string, number[]>();
	source.answers.forEach((answer, index) => {
		const own = new Set<string>();
		for (const text of [answer.label, ...(answer.aliases ?? [])].flatMap(
			authoredForms,
		))
			for (const key of generateFrom(normalise(text).tokens, affixTokens))
				own.add(key);
		for (const key of own) {
			const owner = authored.get(key);
			if (owner !== undefined) {
				if (owner !== index)
					dropped.push({
						key,
						answers: [idOf(index), idOf(owner)],
						why: 'equals an authored key',
					});
				continue;
			}
			const list = candidates.get(key);
			if (list) list.push(index);
			else candidates.set(key, [index]);
		}
	});
	const generated: [string, number][] = [];
	for (const [key, owners] of candidates) {
		if (wrong.has(key)) {
			dropped.push({
				key,
				answers: owners.map(idOf),
				why: 'equals a known wrong form',
			});
		} else if (blocked.includes(key)) {
			dropped.push({
				key,
				answers: owners.map(idOf),
				why: 'equals a blocked term',
			});
		} else if (owners.length > 1) {
			dropped.push({
				key,
				answers: owners.map(idOf),
				why: 'generated for two answers',
			});
		} else {
			const owner = owners[0];
			if (owner !== undefined) generated.push([key, owner]);
		}
	}

	const prompt: CompiledPrompt = {
		v: 1,
		id: source.id,
		answers: source.answers.map((a) =>
			a.exact === true
				? { id: a.id, label: a.label, bits: a.bits, exact: true }
				: { id: a.id, label: a.label, bits: a.bits },
		),
		keys,
		generated,
		forms,
		invalid: (source.invalid ?? []).map((entry) => ({
			id: entry.id,
			reason: entry.reason,
			duringPlay: entry.duringPlay ?? true,
		})),
		invalidKeys,
		blocked,
		affixes: [...affixTokens],
		typos: source.typos ?? true,
	};
	return {
		prompt,
		report: {
			dropped,
			near: nearPairs([...keys, ...generated], source.answers),
		},
	};
}
