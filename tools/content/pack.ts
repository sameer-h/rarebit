import { createHash } from 'node:crypto';
import { countWords } from '../../src/core/clock.ts';
import {
	type AnswerSource,
	type CompiledPrompt,
	CompileError,
	type CompileReport,
	compilePrompt,
	type PromptSource,
} from '../../src/core/match/compile.ts';
import { createMatcher } from '../../src/core/match/judge.ts';
import { normalise } from '../../src/core/match/normalise.ts';
import type { Round } from '../../src/core/types.ts';
import type { Listed, PromptCard } from '../../src/ports/content.ts';
import { panelScores } from './panel.ts';
import { rate } from './rarity.ts';
import type {
	Entity,
	Prompt,
	RarityRow,
	Shown,
	SimFile,
	Tree,
} from './types.ts';

export interface Packed {
	card: PromptCard;
	match: CompiledPrompt;
	about: Record<string, string>;
	picks: string[];
	listed: Listed[];
	known: (string | null)[];
	report: CompileReport;
}

export function filesOf(prompt: Prompt): string[] {
	return [
		`prompts/${prompt.round}/${prompt.id}.json`,
		`sets/${prompt.set}.json`,
		`signals/${prompt.set}.json`,
		`panel/${prompt.id}.json`,
		`rarity/${prompt.id}.json`,
		`sim/${prompt.id}.json`,
		`checked/${prompt.set}.json`,
	];
}

export function fingerprint(entity: Entity, shown?: Shown): string {
	const fields = [
		entity.label,
		entity.aliases,
		entity.explain.standard ?? null,
		entity.explain.hard ?? null,
		entity.link,
		entity.facts.year ?? null,
		entity.facts.country ?? null,
		entity.facts.namedAfter ?? null,
	];
	const text = JSON.stringify(
		shown === undefined
			? fields
			: [...fields, shown.label ?? null, shown.line ?? null],
	);
	return createHash('sha256').update(text).digest('hex').slice(0, 12);
}

export function lineFor(
	entity: Entity,
	round: Round,
	shown?: Shown,
): string | undefined {
	return (
		shown?.line ??
		entity.explain[round] ??
		entity.explain.standard ??
		entity.explain.hard
	);
}

export function shownOn(prompt: Prompt, id: string): Shown | undefined {
	return Object.hasOwn(prompt.shown, id) ? prompt.shown[id] : undefined;
}

export function labelOn(prompt: Prompt, entity: Entity): string {
	return shownOn(prompt, entity.id)?.label ?? entity.label;
}

export function lineOn(prompt: Prompt, entity: Entity): string | undefined {
	return lineFor(entity, prompt.round, shownOn(prompt, entity.id));
}

export function membersOf(tree: Tree, prompt: Prompt): Entity[] {
	const set = tree.sets.find((s) => s.id === prompt.set);
	if (set === undefined) return [];
	const members = [...set.entities];
	const seen = new Set(members.map((m) => m.id));
	for (const id of set.also) {
		if (seen.has(id)) continue;
		for (const other of tree.sets) {
			const found = other.entities.find((e) => e.id === id);
			if (found !== undefined) {
				members.push(found);
				seen.add(id);
				break;
			}
		}
	}
	if (prompt.only === null) return members;
	const only = new Set(prompt.only);
	return members.filter((m) => only.has(m.id));
}

export function crowdCounts(packed: Packed, sim: SimFile): Map<string, number> {
	const judge = createMatcher(packed.match);
	const counts = new Map(packed.match.answers.map((a) => [a.id, 0]));
	for (const input of sim.inputs) {
		const verdict = judge(input);
		if (verdict.kind !== 'accept' && verdict.kind !== 'confirm') continue;
		const id = verdict.answer.id;
		counts.set(id, (counts.get(id) ?? 0) + 1);
	}
	return counts;
}

export function ratingOf(
	tree: Tree,
	prompt: Prompt,
): { rows: RarityRow[]; problems: string[] } {
	const members = membersOf(tree, prompt);
	const ids = members.map((m) => m.id);
	const problems: string[] = [];
	const signals = tree.signals.find((s) => s.set === prompt.set);
	const panel = tree.panels.find((p) => p.prompt === prompt.id);
	const wantsFetched = prompt.signals.some(
		(s) => s !== 'panel' && s !== 'crowd',
	);
	if (wantsFetched && signals === undefined) {
		problems.push(`no signals file for set ${prompt.set}`);
	}
	if (panel === undefined) problems.push('no panel file');
	if (wantsFetched && signals !== undefined) {
		for (const id of ids) {
			if (!Object.hasOwn(signals.entities, id)) {
				problems.push(`${id} is not in the signals file`);
			}
		}
	}
	const sim = tree.sims.find((s) => s.prompt === prompt.id);
	if (prompt.signals.includes('crowd') && sim === undefined) {
		problems.push('no sim file');
	}
	if (problems.length > 0 || panel === undefined) {
		return { rows: [], problems };
	}
	let typed = new Map<string, number>();
	if (prompt.signals.includes('crowd') && sim !== undefined) {
		try {
			typed = crowdCounts(
				packPrompt(tree, prompt, new Map(ids.map((id) => [id, 1]))),
				sim,
			);
		} catch (error) {
			if (!(error instanceof CompileError)) throw error;
			return { rows: [], problems: error.problems };
		}
	}
	const scores = panelScores(panel, ids);
	const answers = ids.map((id) => {
		const own =
			signals !== undefined && Object.hasOwn(signals.entities, id)
				? signals.entities[id]
				: undefined;
		return {
			id,
			values: {
				panel: scores.get(id) ?? 0,
				views: own?.views ?? null,
				langs: own?.langs ?? null,
				so: own?.so ?? null,
				links: own?.links ?? null,
				crowd: typed.get(id) ?? 0,
			},
		};
	});
	const rows = rate({
		round: prompt.round,
		used: prompt.signals,
		answers,
		picks: prompt.picks,
		eggs: prompt.eggs,
		overrides: prompt.overrides,
		panelOnly: prompt.panelOnly.map((x) => x.id),
	});
	return { rows, problems };
}

export function levelsOf(
	tree: Tree,
	prompt: Prompt,
): Map<string, RarityRow> | null {
	const file = tree.rarity.find((r) => r.prompt === prompt.id);
	if (file === undefined || file.revision !== prompt.revision) return null;
	return new Map(file.answers.map((row) => [row.id, row]));
}

export function shownOrder(
	a: { level: number; auto: number; rank: number },
	b: { level: number; auto: number; rank: number },
): number {
	if (a.level !== b.level) return a.level - b.level;
	const handA = a.level === a.auto ? 0 : 1;
	const handB = b.level === b.auto ? 0 : 1;
	if (handA !== handB) return handA - handB;
	return a.rank - b.rank;
}

function byRarity(a: Listed, b: Listed): number {
	if (a.bits !== b.bits) return b.bits - a.bits;
	const x = a.label.toLowerCase();
	const y = b.label.toLowerCase();
	if (x !== y) return x < y ? -1 : 1;
	return a.label < b.label ? -1 : a.label > b.label ? 1 : 0;
}

export function packSource(input: {
	id: string;
	round: Round;
	text: string;
	help: string | null;
	source: PromptSource;
	about: Record<string, string>;
	links: Record<string, string>;
	picks: string[];
	byHand?: string[];
}): Packed {
	const { source } = input;
	const byHand = new Set(input.byHand ?? []);
	const firstOn = (level: number) =>
		source.answers.find((a) => a.bits === level && !byHand.has(a.id)) ??
		source.answers.find((a) => a.bits === level);
	const { prompt, report } = compilePrompt(source);
	const answers: AnswerSource[] = source.answers;
	const ids = new Set(answers.map((a) => a.id));
	const about = Object.fromEntries(
		answers.flatMap((a) =>
			Object.hasOwn(input.about, a.id) ? [[a.id, input.about[a.id] ?? '']] : [],
		),
	);
	const picks = input.picks.filter((id) => ids.has(id));
	const listed = answers
		.map((a) => ({
			id: a.id,
			label: a.label,
			bits: a.bits,
			about: Object.hasOwn(about, a.id) ? (about[a.id] ?? null) : null,
			link: Object.hasOwn(input.links, a.id)
				? (input.links[a.id] ?? null)
				: null,
			pick: picks.includes(a.id),
		}))
		.sort(byRarity);
	const one = firstOn(1);
	const letters = one
		? Array.from(one.label).filter((c) => /[\p{L}\p{N}]/u.test(c))
		: [];
	const card: PromptCard = {
		id: input.id,
		text: input.text,
		words: countWords(input.text),
		help: input.help,
		count: answers.length,
		hint:
			one && input.round === 'standard'
				? {
						first: letters[0]?.toUpperCase() ?? '',
						letters: letters.length,
					}
				: null,
	};
	const known = [1, 2, 3, 4, 5, 6, 7].map(
		(level) => firstOn(level)?.id ?? null,
	);
	return { card, match: prompt, about, picks, listed, known, report };
}

export function packPrompt(
	tree: Tree,
	prompt: Prompt,
	levels?: Map<string, number>,
): Packed {
	const rows = levels === undefined ? levelsOf(tree, prompt) : null;
	if (levels === undefined && rows === null) {
		throw new Error(
			`${prompt.id}: the levels are out of date or missing; run node tools/content/levels.ts`,
		);
	}
	const ranked = membersOf(tree, prompt).map((entity) => {
		const row = rows?.get(entity.id);
		const level = levels === undefined ? row?.level : levels.get(entity.id);
		if (level === undefined) {
			throw new Error(
				`${prompt.id}: ${entity.id} has no level; the levels are out of date`,
			);
		}
		const hand = row !== undefined && row.level !== row.auto;
		return { entity, level, rank: row?.rank ?? 0, hand };
	});
	ranked.sort((a, b) => a.rank - b.rank);
	const about: Record<string, string> = {};
	const links: Record<string, string> = {};
	const answers: AnswerSource[] = ranked.map(({ entity, level }) => {
		const line = lineOn(prompt, entity);
		if (line !== undefined) about[entity.id] = line;
		if (entity.link !== null) links[entity.id] = entity.link;
		const extra = Object.hasOwn(prompt.extra, entity.id)
			? (prompt.extra[entity.id] ?? [])
			: [];
		const label = labelOn(prompt, entity);
		const own =
			normalise(label).key === normalise(entity.label).key
				? []
				: [entity.label];
		const answer: AnswerSource = {
			id: entity.id,
			label,
			aliases: [...own, ...entity.aliases, ...extra],
			bits: level,
		};
		if (prompt.exact.includes(entity.id)) answer.exact = true;
		return answer;
	});
	return packSource({
		id: prompt.id,
		round: prompt.round,
		text: prompt.text,
		help: prompt.help,
		source: {
			id: prompt.id,
			answers,
			affixes: prompt.affixes,
			blocked: prompt.blocked,
			typos: prompt.typos,
			invalid: prompt.invalid,
		},
		about,
		links,
		picks: prompt.picks,
		byHand: ranked.filter((r) => r.hand).map((r) => r.entity.id),
	});
}
