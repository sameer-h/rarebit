import { hash32 } from '../../src/content/scramble.ts';
import type { Round } from '../../src/core/types.ts';
import { labelOn } from './pack.ts';
import { shuffled } from './random.ts';
import type { Entity, PanelFile, Prompt } from './types.ts';

export const AUDIENCE: Record<Round, string> = {
	standard:
		'anyone curious about technology: they use phones, apps and the web every day and follow tech news a little, and have not studied computer science',
	hard: 'computer-science students and working software developers',
};

const SKELETON =
	'{"crowd": {"<id>": 40, "other": 10, "blank": 5}, "familiarity": {"<id>": 3}, "picks": ["<id>"]}';

const RUNS = [1, 2, 3, 4, 5];

const SCALE = [
	'0 = almost nobody in this audience has heard of it',
	'1 = specialists only',
	'2 = recognised by many and named by few',
	'3 = commonly known',
	'4 = among the first to mind',
];

export function runSeed(prompt: string, revision: number, run: number): number {
	return hash32(`${prompt}#${revision}#${run}`);
}

export function panelBrief(
	prompt: Prompt,
	members: Entity[],
	run: number,
): string {
	const order = shuffled(members, runSeed(prompt.id, prompt.revision, run));
	const lines = order.map((m) => `${m.id} | ${labelOn(prompt, m)}`).join('\n');
	return [
		'You are helping to estimate how well known each answer to a trivia question is. The question is:',
		prompt.text,
		`What counts as an answer: ${prompt.scope}`,
		`The players are ${AUDIENCE[prompt.round]}. Judge each answer by what this audience knows, not by the order of the list below.`,
		'Please do three things.',
		'1. Imagine 100 players who each give one answer. Share the 100 players out across the 12 likeliest answers, plus "other" for any answer not in the list and "blank" for players who give none. The shares are whole numbers and add up to 100.',
		[
			'2. Rate every answer in the list from 0 to 4 for how familiar it is to this audience:',
			...SCALE,
		].join('\n'),
		'3. Name up to three popular picks: answers that feel obscure but that many players would give.',
		`The answers, one per line as "id | label":\n${lines}`,
		`Reply with one JSON object and nothing else, in this form:\n${SKELETON}`,
		[
			'Reminders:',
			'- Every key is an id from the left of a line, never a label.',
			'- Every id in the list appears once under "familiarity", with a whole number from 0 to 4.',
			'- The numbers under "crowd" add up to exactly 100; check the total before you reply.',
			'- The numbers in the form above only show its shape; replace every one with your own judgement.',
		].join('\n'),
	].join('\n\n');
}

const TOP_UP_SKELETON = '{"familiarity": {"<id>": 2}, "head": ["<id>"]}';

export function topUpBrief(
	prompt: Prompt,
	members: Entity[],
	unrated: string[],
	run: number,
): string {
	const order = shuffled(members, runSeed(prompt.id, prompt.revision, run));
	const marked = new Set(unrated);
	const lines = order
		.map((m) => {
			const line = `${m.id} | ${labelOn(prompt, m)}`;
			return marked.has(m.id) ? `${line} | RATE THIS ONE` : line;
		})
		.join('\n');
	return [
		'You are helping to estimate how well known each answer to a trivia question is. The question is:',
		prompt.text,
		`What counts as an answer: ${prompt.scope}`,
		`The players are ${AUDIENCE[prompt.round]}. Judge each answer by what this audience knows, not by the order of the list below.`,
		'The list below holds every answer. Only the lines ending "RATE THIS ONE" are for you; the other lines are there so that you see the whole list. Please do two things, for the marked answers alone.',
		[
			'1. Rate each marked answer from 0 to 4 for how familiar it is to this audience:',
			...SCALE,
		].join('\n'),
		'2. Imagine 100 players who each give one answer to the question. Name each marked answer that would be among the 12 answers these players give most often.',
		`The answers, one per line as "id | label":\n${lines}`,
		`Reply with one JSON object and nothing else, in this form:\n${TOP_UP_SKELETON}`,
		[
			'Reminders:',
			'- Every key is an id from the left of a line, never a label.',
			'- "familiarity" holds every marked id once, with a whole number from 0 to 4, and no unmarked id.',
			'- "head" lists the marked ids that would be among the 12 most given; it is an empty list when there are none.',
			'- The numbers in the form above only show its shape; replace every one with your own judgement.',
		].join('\n'),
	].join('\n\n');
}

function objectIn(text: string): Record<string, unknown> | null {
	const start = text.indexOf('{');
	const end = text.lastIndexOf('}');
	if (start < 0 || end < start) return null;
	let value: unknown;
	try {
		value = JSON.parse(text.slice(start, end + 1));
	} catch {
		return null;
	}
	if (typeof value !== 'object' || value === null || Array.isArray(value)) {
		return null;
	}
	return value as Record<string, unknown>;
}

export function readRun(
	text: string,
): { crowd: unknown; familiarity: unknown; picks: unknown } | null {
	const o = objectIn(text);
	if (o === null) return null;
	return { crowd: o.crowd, familiarity: o.familiarity, picks: o.picks };
}

export function readTopUp(
	text: string,
): { familiarity: unknown; head: unknown } | null {
	const o = objectIn(text);
	if (o === null) return null;
	return { familiarity: o.familiarity, head: o.head };
}

export function panelProblems(file: PanelFile, ids: string[]): string[] {
	const known = new Set(ids);
	const problems: string[] = [];
	for (const n of RUNS) {
		if (!file.runs.some((r) => r.run === n))
			problems.push(`run ${n} is missing`);
	}
	for (const r of file.runs) {
		const at = `run ${r.run}`;
		for (const id of ids) {
			if (!Object.hasOwn(r.familiarity, id))
				problems.push(`${at}: ${id} is not rated`);
		}
		for (const id of Object.keys(r.familiarity)) {
			if (!known.has(id))
				problems.push(`${at}: ${id} is rated but is not an answer`);
		}
		let total = 0;
		let named = 0;
		for (const [id, n] of Object.entries(r.crowd)) {
			total += n;
			if (id === 'other' || id === 'blank') continue;
			named++;
			if (!known.has(id))
				problems.push(`${at}: the crowd names ${id}, which is not an answer`);
		}
		if (named > 12)
			problems.push(`${at}: the crowd names ${named} answers, not at most 12`);
		if (total !== 100)
			problems.push(`${at}: the crowd adds up to ${total}, not 100`);
		for (const id of r.picks) {
			if (!known.has(id))
				problems.push(`${at}: the pick ${id} is not an answer`);
		}
		const seed = runSeed(file.prompt, file.revision, r.run);
		if (r.seed !== seed)
			problems.push(`${at}: the seed is ${r.seed}, not ${seed}`);
	}
	return problems;
}

export function panelScores(
	file: PanelFile,
	ids: string[],
): Map<string, number> {
	const n = file.runs.length;
	const scores = new Map<string, number>();
	for (const id of ids) {
		let familiarity = 0;
		let crowd = 0;
		for (const r of file.runs) {
			familiarity += Object.hasOwn(r.familiarity, id)
				? (r.familiarity[id] ?? 0)
				: 0;
			crowd += (Object.hasOwn(r.crowd, id) ? (r.crowd[id] ?? 0) : 0) / 100;
		}
		scores.set(id, n === 0 ? 0 : familiarity / n + crowd / n);
	}
	return scores;
}
