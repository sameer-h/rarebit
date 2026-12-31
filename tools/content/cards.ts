import {
	checkedLine,
	countLine,
	cutForms,
	cutGroups,
	cutNotes,
	cutScope,
	flagsLine,
	levelLine,
	noteSections,
	simLine,
} from '../../src/content/cardlines.ts';
import { hash32 } from '../../src/content/scramble.ts';
import type { Round } from '../../src/core/types.ts';
import {
	filesOf,
	fingerprint,
	labelOn,
	levelsOf,
	lineOn,
	membersOf,
	type Packed,
	packPrompt,
	shownOrder,
} from './pack.ts';
import { shuffled } from './random.ts';
import { TARGETS } from './rarity.ts';
import { simResult } from './rules.ts';
import { trapNotes } from './traps.ts';
import { type Problem, showProblem } from './tree.ts';
import { type Prompt, TRACKS, type Tree } from './types.ts';

export interface Card {
	id: string;
	round: Round;
	track: string;
	status: Prompt['status'];
	text: string;
	scope: string;
	flags: string[];
	help: string | null;
	count: number;
	noLink: number;
	levels: {
		level: number;
		answers: number;
		share: number;
		target: number;
	}[];
	top: { label: string; level: number }[];
	picks: string[];
	eggs: { label: string; about: string | null }[];
	invalid: { forms: string[]; reason: string; duringPlay: boolean }[];
	tail: { label: string; level: number; about: string | null }[];
	near: [string, string][];
	sim: {
		inputs: number;
		rejected: number | null;
		unreviewed: number | null;
		noise: number | null;
	} | null;
	checked: { done: number; of: number };
	wording: string[];
	panelOnly: { label: string; reason: string }[];
	names: string[];
	problems: string[];
}

export interface CardsReply {
	cards: Card[];
	other: string[];
}

function order(a: Prompt, b: Prompt): number {
	if (a.round !== b.round) return a.round === 'standard' ? -1 : 1;
	const rank = (p: Prompt) => {
		const at = TRACKS[p.round].indexOf(p.track);
		return at < 0 ? TRACKS[p.round].length : at;
	};
	if (rank(a) !== rank(b)) return rank(a) - rank(b);
	return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

export function uniquePairs(pairs: [string, string][]): [string, string][] {
	const seen = new Set<string>();
	return pairs.filter(([a, b]) => {
		const key = JSON.stringify(a < b ? [a, b] : [b, a]);
		if (seen.has(key)) return false;
		seen.add(key);
		return true;
	});
}

export function cardOf(tree: Tree, prompt: Prompt, problems: Problem[]): Card {
	const members = membersOf(tree, prompt);
	const byId = new Map(members.map((m) => [m.id, m]));
	const labelOf = (id: string) => {
		const e = byId.get(id);
		return e === undefined ? id : labelOn(prompt, e);
	};
	const lineOf = (id: string): string | null => {
		const e = byId.get(id);
		return e === undefined ? null : (lineOn(prompt, e) ?? null);
	};
	const rows = levelsOf(tree, prompt);
	const own = new Set(filesOf(prompt));
	const shown = problems.filter((p) => own.has(p.file)).map(showProblem);

	const levelAt = new Map<string, number>(
		members.map((m) => [m.id, rows?.get(m.id)?.level ?? 1]),
	);
	let packed: Packed | null = null;
	try {
		packed = packPrompt(tree, prompt, levelAt);
	} catch (error) {
		shown.push(
			`${prompt.id}: packing failed: ${error instanceof Error ? error.message : String(error)}`,
		);
	}

	const ranked =
		rows === null ? [] : [...rows.values()].sort((a, b) => a.rank - b.rank);
	const levels =
		rows === null
			? []
			: TARGETS.map((target, i) => {
					const level = i + 1;
					const here = ranked.filter(
						(r) => (r.level === 8 ? r.auto : r.level) === level,
					);
					return {
						level,
						answers: here.length,
						share: here.reduce((sum, r) => sum + r.share, 0),
						target,
					};
				});
	const top = [...ranked]
		.sort(shownOrder)
		.filter((r) => byId.has(r.id))
		.slice(0, 10)
		.map((r) => ({ label: labelOf(r.id), level: r.level }));
	const tail = shuffled(
		ranked.filter((r) => byId.has(r.id) && r.level >= 5 && r.level <= 7),
		hash32(prompt.id),
	)
		.slice(0, 5)
		.map((r) => ({
			label: labelOf(r.id),
			level: r.level,
			about: lineOf(r.id),
		}));

	const sim = tree.sims.find((s) => s.prompt === prompt.id);
	let simCard: Card['sim'] = null;
	if (sim !== undefined) {
		const result = packed === null ? null : simResult(packed, sim);
		simCard = {
			inputs: sim.inputs.length,
			rejected: result === null ? null : result.rejected.length,
			unreviewed: result === null ? null : result.unreviewed.length,
			noise: result === null ? null : result.noise,
		};
	}
	const marks = tree.checks.find((c) => c.set === prompt.set)?.checked ?? {};
	const wording = wordingNotes(
		members.flatMap((m) => {
			const text = lineOn(prompt, m);
			return text === undefined ? [] : [{ label: labelOn(prompt, m), text }];
		}),
	);

	return {
		id: prompt.id,
		round: prompt.round,
		track: prompt.track,
		status: prompt.status,
		text: prompt.text,
		scope: prompt.scope,
		flags: prompt.flags,
		help: prompt.help,
		count: members.length,
		noLink: members.filter((m) => m.link === null).length,
		levels,
		top,
		picks: prompt.picks.map(labelOf),
		eggs: prompt.eggs.map((id) => ({ label: labelOf(id), about: lineOf(id) })),
		invalid: prompt.invalid.map((i) => ({
			forms: i.forms,
			reason: i.reason,
			duringPlay: i.duringPlay,
		})),
		tail,
		near: uniquePairs(
			(packed?.report.near ?? []).map((n): [string, string] => [
				labelOf(n.a),
				labelOf(n.b),
			]),
		),
		sim: simCard,
		checked: {
			done: members.filter(
				(m) => Object.hasOwn(marks, m.id) && marks[m.id] === fingerprint(m),
			).length,
			of: members.length,
		},
		wording,
		panelOnly: prompt.panelOnly.map((x) => ({
			label: labelOf(x.id),
			reason: x.reason,
		})),
		names: trapNotes(tree, prompt),
		problems: shown,
	};
}

export function cardsOf(tree: Tree, problems: Problem[]): Card[] {
	return [...tree.prompts]
		.sort(order)
		.map((prompt) => cardOf(tree, prompt, problems));
}

export function cardsReply(tree: Tree, problems: Problem[]): CardsReply {
	const owned = new Set(tree.prompts.flatMap(filesOf));
	return {
		cards: cardsOf(tree, problems),
		other: problems.filter((p) => !owned.has(p.file)).map(showProblem),
	};
}

const hiddenOf = (duringPlay: boolean) =>
	duringPlay ? '' : ' (not shown to players)';
const aboutOf = (about: string | null) => (about === null ? '' : `: ${about}`);

export function cardText(card: Card, all = false): string[] {
	const lines = [
		card.text,
		`${card.id} · ${card.status} · ${card.round} · ${card.track}`,
		`Scope: ${all ? card.scope : cutScope(card.scope)}`,
	];
	const flags = flagsLine(card.flags);
	if (flags !== null) lines.push(flags);
	if (card.help !== null) lines.push(`Help: ${card.help}`);
	lines.push(countLine(card.count, card.noLink));
	if (card.levels.length === 0) lines.push('No current levels.');
	else {
		lines.push('Levels:');
		for (const l of card.levels) lines.push(`  ${levelLine(l)}`);
	}
	if (card.top.length > 0) {
		lines.push('Most given:');
		for (const [i, a] of card.top.entries()) {
			lines.push(`  ${i + 1}. ${a.label} (level ${a.level})`);
		}
	}
	lines.push(
		card.picks.length === 0
			? 'Popular picks: none'
			: `Popular picks: ${card.picks.join(', ')}`,
	);
	if (card.eggs.length === 0) lines.push('Easter eggs: none');
	else {
		lines.push('Easter eggs:');
		for (const e of card.eggs) lines.push(`  ${e.label}${aboutOf(e.about)}`);
	}
	if (card.invalid.length === 0) lines.push('Known wrong answers: none');
	else {
		lines.push('Known wrong answers:');
		const { shown, more } = all
			? { shown: card.invalid, more: null }
			: cutGroups(card.invalid);
		for (const w of shown) {
			lines.push(
				`  ${all ? w.forms.join(', ') : cutForms(w.forms)}: ${w.reason}${hiddenOf(w.duringPlay)}`,
			);
		}
		if (more !== null) lines.push(`  ${more}`);
	}
	if (card.tail.length > 0) {
		lines.push('From the rare end:');
		for (const a of card.tail) {
			lines.push(`  ${a.label} (level ${a.level})${aboutOf(a.about)}`);
		}
	}
	lines.push(
		card.near.length === 0
			? 'One typo apart: none'
			: `One typo apart: ${card.near.map(([a, b]) => `${a} / ${b}`).join('; ')}`,
	);
	lines.push(simLine(card.sim), checkedLine(card.checked));
	for (const section of noteSections(card)) {
		const shown = all ? section.lines : cutNotes(section.lines);
		lines.push(`${section.title}:`, ...shown.map((l) => `  ${l}`));
	}
	if (card.problems.length > 0) {
		lines.push('Problems:', ...card.problems.map((p) => `  ${p}`));
	}
	return lines;
}

const SOURCES = ['wikidata', 'wikipedia'];
const EDGES = /^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu;
const RUN = 5;
const MOST_RUNS = 3;
const REPEATED = 5;

function wordsOf(text: string): string[] {
	return text
		.toLowerCase()
		.split(/\s+/)
		.map((w) => w.replace(EDGES, ''))
		.filter((w) => w !== '');
}

export function wordingNotes(
	lines: { label: string; text: string }[],
): string[] {
	const words = lines.map((l) => wordsOf(l.text));
	const holders = new Map<string, Set<number>>();
	for (const [at, list] of words.entries()) {
		for (let i = 0; i + RUN <= list.length; i++) {
			const run = list.slice(i, i + RUN).join(' ');
			const set = holders.get(run) ?? new Set<number>();
			set.add(at);
			holders.set(run, set);
		}
	}
	const repeated = [...holders]
		.filter(([, set]) => set.size >= REPEATED)
		.sort((a, b) => b[1].size - a[1].size || (a[0] < b[0] ? -1 : 1));
	const notes: string[] = [];
	const seen: string[][] = [];
	for (const [run, set] of repeated) {
		const parts = run.split(' ');
		const head = parts.slice(0, RUN - 1).join(' ');
		const tail = parts.slice(1).join(' ');
		const overlaps = seen.some(
			(other) =>
				other.slice(1).join(' ') === head ||
				other.slice(0, RUN - 1).join(' ') === tail,
		);
		seen.push(parts);
		if (overlaps || notes.length >= MOST_RUNS) continue;
		notes.push(`repeated in ${set.size} lines: "${run}"`);
	}
	if (repeated.length > 0) {
		const holding = new Set(repeated.flatMap(([, set]) => [...set]));
		notes.push(
			`${holding.size} of ${lines.length} lines hold a run of five words that four or more other lines also hold`,
		);
	}
	for (const [at, line] of lines.entries()) {
		const word = SOURCES.find((s) => words[at]?.includes(s));
		if (word !== undefined)
			notes.push(`${line.label}: names a source ("${word}")`);
	}
	return notes;
}
