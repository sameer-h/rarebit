import { countWords } from '../core/clock.ts';
import {
	type CompiledPrompt,
	compilePrompt,
	type PromptSource,
} from '../core/match/compile.ts';
import { createMatcher } from '../core/match/judge.ts';
import type { Round } from '../core/types.ts';
import type {
	ContentSource,
	Listed,
	PlayContent,
	RevealContent,
} from '../ports/content.ts';

export interface TestPrompt {
	text: string;
	match: PromptSource;
	about?: Record<string, string>;
	links?: Record<string, string>;
	picks?: string[];
}

interface Built {
	name: string;
	file: TestPrompt;
	prompt: CompiledPrompt;
}

function build(
	names: readonly string[] | undefined,
	prompts: Record<string, TestPrompt>,
): Built[] | null {
	if (names === undefined || names.length === 0) return null;
	try {
		return names.map((name) => {
			const file = Object.hasOwn(prompts, name) ? prompts[name] : undefined;
			if (file === undefined) throw new Error(`unknown test prompt ${name}`);
			return { name, file, prompt: compilePrompt(file.match).prompt };
		});
	} catch {
		return null;
	}
}

function byRarity(a: Listed, b: Listed): number {
	if (a.bits !== b.bits) return b.bits - a.bits;
	const x = a.label.toLowerCase();
	const y = b.label.toLowerCase();
	if (x !== y) return x < y ? -1 : 1;
	return a.label < b.label ? -1 : a.label > b.label ? 1 : 0;
}

export function fixtureContent(
	rounds: Partial<Record<Round, readonly string[]>>,
	prompts: Record<string, TestPrompt>,
): ContentSource {
	return {
		play: async (round): Promise<PlayContent | null> => {
			const files = build(rounds[round], prompts);
			if (files === null) return null;
			const compiled = files.map(({ prompt }) => prompt);
			const matchers = compiled.map(createMatcher);
			return {
				prompts: files.map(({ name, file }, i) => {
					const answers = compiled[i]?.answers ?? [];
					const one = answers.find((a) => a.bits === 1);
					const letters = one ? Array.from(one.label) : [];
					return {
						id: name,
						text: file.text,
						words: countWords(file.text),
						help: null,
						count: answers.length,
						hint:
							one && round === 'standard'
								? {
										first: letters[0]?.toUpperCase() ?? '',
										letters: letters.filter((c) => /[\p{L}\p{N}]/u.test(c))
											.length,
									}
								: null,
					};
				}),
				about: (prompt, id) => {
					const lines = files[prompt]?.file.about;
					return lines !== undefined && Object.hasOwn(lines, id)
						? (lines[id] ?? null)
						: null;
				},
				pick: (prompt, id) => files[prompt]?.file.picks?.includes(id) ?? false,
				judge: {
					judge: (prompt, input) => {
						const match = matchers[prompt];
						return match === undefined
							? { kind: 'reject', why: 'no-match' }
							: match(input);
					},
				},
			};
		},
		reveal: async (round): Promise<RevealContent | null> => {
			const files = build(rounds[round], prompts);
			if (files === null) return null;
			return {
				answers: files.map(({ file, prompt }) =>
					prompt.answers
						.map((a) => ({
							id: a.id,
							label: a.label,
							bits: a.bits,
							about:
								file.about !== undefined && Object.hasOwn(file.about, a.id)
									? (file.about[a.id] ?? null)
									: null,
							link:
								file.links !== undefined && Object.hasOwn(file.links, a.id)
									? (file.links[a.id] ?? null)
									: null,
							pick: file.picks?.includes(a.id) ?? false,
						}))
						.sort(byRarity),
				),
				known: files.map(({ prompt }) =>
					[1, 2, 3, 4, 5, 6, 7].map(
						(level) => prompt.answers.find((a) => a.bits === level)?.id ?? null,
					),
				),
			};
		},
	};
}

export function firstWorth(
	content: RevealContent,
	prompt: number,
	bits: number,
): string {
	const list = content.answers[prompt] ?? [];
	return (list.find((a) => a.bits === bits) ?? list[0])?.label ?? '';
}
