import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { membersOf } from '../pack.ts';
import {
	panelBrief,
	panelProblems,
	readRun,
	readTopUp,
	runSeed,
	topUpBrief,
} from '../panel.ts';
import { loadTree, shapeTree } from '../shape.ts';
import { showProblem } from '../tree.ts';
import type { PanelFile, Prompt, Tree } from '../types.ts';
import {
	fail,
	findPrompt,
	isOut,
	locked,
	type Out,
	writeWhole,
} from './shared.ts';

export function panelBriefOf(
	dir: string,
	id: string,
	run: number,
	added = false,
): Out {
	const { tree } = loadTree(dir);
	const prompt = findPrompt(tree, id);
	if (isOut(prompt)) return prompt;
	if (!Number.isInteger(run) || run < 1 || run > 5) {
		return fail('the run must be a number from 1 to 5');
	}
	const members = membersOf(tree, prompt);
	if (!added) {
		return { lines: panelBrief(prompt, members, run).split('\n'), ok: true };
	}
	const found = topUpTarget(tree, prompt, run);
	if (isOut(found)) return found;
	const refused = topUpRefusal(members.length, found.unrated);
	if (refused !== null) return refused;
	return {
		lines: topUpBrief(prompt, members, found.unrated, run).split('\n'),
		ok: true,
	};
}

function topUpRefusal(total: number, unrated: string[]): Out | null {
	if (unrated.length === 0) return fail('every answer is rated');
	if (unrated.length * 10 > total) {
		return fail(
			`${unrated.length} of ${total} answers are unrated, more than a tenth: run the panel again`,
		);
	}
	return null;
}

function topUpTarget(
	tree: Tree,
	prompt: Prompt,
	run: number,
): { file: PanelFile; unrated: string[] } | Out {
	const file = tree.panels.find((p) => p.prompt === prompt.id);
	if (file === undefined) return fail(`no panel file for ${prompt.id}`);
	if (file.revision !== prompt.revision) {
		return fail(
			`the panel is for revision ${file.revision}, not ${prompt.revision}: run the panel again`,
		);
	}
	const mine = file.runs.find((r) => r.run === run);
	if (mine === undefined) {
		return fail(
			`run ${run} is not in the panel: a top-up adds to a run that exists`,
		);
	}
	const unrated = membersOf(tree, prompt)
		.map((m) => m.id)
		.filter((x) => !Object.hasOwn(mine.familiarity, x));
	return { file, unrated };
}

function unreadablePanel(
	problems: ReturnType<typeof loadTree>['problems'],
	file: string,
): Out | null {
	const unreadable = problems.filter(
		(p) =>
			p.file === file && !p.message.startsWith('not in the standard layout'),
	);
	return unreadable.length > 0 ? fail(...unreadable.map(showProblem)) : null;
}

export function panelDrop(dir: string, id: string): Out {
	return locked(join(dir, `panel/${id}.json`), () => dropLocked(dir, id));
}

function dropLocked(dir: string, id: string): Out {
	const { tree, problems } = loadTree(dir);
	const prompt = findPrompt(tree, id);
	if (isOut(prompt)) return prompt;
	const file = `panel/${id}.json`;
	const bad = unreadablePanel(problems, file);
	if (bad !== null) return bad;
	const panel = tree.panels.find((p) => p.prompt === id);
	if (panel === undefined) return fail(`no panel file for ${id}`);
	if (panel.revision !== prompt.revision) {
		return fail(
			`the panel is for revision ${panel.revision}, not ${prompt.revision}: run the panel again`,
		);
	}
	const known = new Set(membersOf(tree, prompt).map((m) => m.id));
	const gone = new Set<string>();
	const named: string[] = [];
	for (const r of panel.runs) {
		for (const [x, share] of Object.entries(r.crowd)) {
			if (x !== 'other' && x !== 'blank' && !known.has(x)) {
				named.push(
					`run ${r.run}: the crowd gives ${x} ${share} of 100: an answer the crowd named cannot be dropped; run the panel again`,
				);
			}
		}
		for (const x of Object.keys(r.familiarity)) if (!known.has(x)) gone.add(x);
		for (const x of r.picks) if (!known.has(x)) gone.add(x);
	}
	if (named.length > 0) return fail(...named);
	if (gone.size === 0) return { lines: ['nothing to drop'], ok: true };
	const value: unknown = JSON.parse(
		JSON.stringify({
			...panel,
			runs: panel.runs.map((r) => ({
				...r,
				familiarity: Object.fromEntries(
					Object.entries(r.familiarity).filter(([x]) => known.has(x)),
				),
				picks: r.picks.filter((x) => known.has(x)),
			})),
		}),
	);
	const shaped = shapeTree([
		{ file, kind: 'panel', name: id, folder: '', value },
	]);
	if (shaped.problems.length > 0)
		return fail(...shaped.problems.map(showProblem));
	const built: PanelFile | undefined = shaped.tree.panels[0];
	if (built === undefined) return fail(`${file}: not a panel file`);
	writeWhole(dir, file, built);
	return {
		lines: [
			`dropped ${[...gone].join(', ')} from ${built.runs.length} runs of ${file}`,
		],
		ok: true,
	};
}

export function panelTopUp(
	dir: string,
	id: string,
	run: number,
	text: string,
): Out {
	return locked(join(dir, `panel/${id}.json`), () =>
		topUpLocked(dir, id, run, text),
	);
}

function topUpLocked(dir: string, id: string, run: number, text: string): Out {
	const { tree, problems } = loadTree(dir);
	const prompt = findPrompt(tree, id);
	if (isOut(prompt)) return prompt;
	if (!Number.isInteger(run) || run < 1 || run > 5) {
		return fail('the run must be a number from 1 to 5');
	}
	const file = `panel/${id}.json`;
	const bad = unreadablePanel(problems, file);
	if (bad !== null) return bad;
	const found = topUpTarget(tree, prompt, run);
	if (isOut(found)) return found;
	const refused = topUpRefusal(membersOf(tree, prompt).length, found.unrated);
	if (refused !== null) return refused;
	const reply = readTopUp(text);
	if (reply === null) return fail('no reply found');
	const at = `run ${run}`;
	const rated = reply.familiarity;
	if (typeof rated !== 'object' || rated === null || Array.isArray(rated)) {
		return fail(`${at}: "familiarity" must be an object of ratings`);
	}
	const asked = new Set(found.unrated);
	const wrong: string[] = [];
	for (const x of found.unrated) {
		if (!Object.hasOwn(rated, x)) wrong.push(`${at}: ${x} is not rated`);
	}
	for (const x of Object.keys(rated)) {
		if (!asked.has(x)) wrong.push(`${at}: ${x} was not asked for`);
	}
	if (wrong.length > 0) return fail(...wrong);
	const head = reply.head;
	if (!Array.isArray(head) || head.some((x) => typeof x !== 'string')) {
		return fail(`${at}: "head" must be a list of ids`);
	}
	const heads: string[] = head.filter((x) => typeof x === 'string');
	const stray = heads.filter((x) => !asked.has(x));
	if (stray.length > 0) {
		return fail(
			`${at}: "head" names ${stray.join(', ')}, which was not asked for`,
		);
	}
	if (heads.length > 0) {
		return fail(
			`${at}: ${heads.join(', ')} would be among the most given: an added answer of that kind needs a whole panel (raise the prompt's revision and run it again)`,
		);
	}
	const value: unknown = JSON.parse(
		JSON.stringify({
			...found.file,
			runs: found.file.runs.map((r) =>
				r.run === run
					? { ...r, familiarity: { ...r.familiarity, ...rated } }
					: r,
			),
		}),
	);
	const shaped = shapeTree([
		{ file, kind: 'panel', name: id, folder: '', value },
	]);
	if (shaped.problems.length > 0)
		return fail(...shaped.problems.map(showProblem));
	const built: PanelFile | undefined = shaped.tree.panels[0];
	if (built === undefined) return fail(`${file}: not a panel file`);
	writeWhole(dir, file, built);
	return {
		lines: [`added ${found.unrated.length} ratings to run ${run} of ${file}`],
		ok: true,
	};
}

function sortedPicks(picks: unknown): unknown {
	return Array.isArray(picks) ? [...picks].sort() : picks;
}

export function panelAdd(
	dir: string,
	id: string,
	run: number,
	text: string,
): Out {
	return locked(join(dir, `panel/${id}.json`), () =>
		addLocked(dir, id, run, text),
	);
}

function addLocked(dir: string, id: string, run: number, text: string): Out {
	const { tree, problems } = loadTree(dir);
	const prompt = findPrompt(tree, id);
	if (isOut(prompt)) return prompt;
	if (!Number.isInteger(run) || run < 1 || run > 5) {
		return fail('the run must be a number from 1 to 5');
	}
	const file = `panel/${id}.json`;
	const unreadable = problems.filter(
		(p) =>
			p.file === file && !p.message.startsWith('not in the standard layout'),
	);
	if (unreadable.length > 0) return fail(...unreadable.map(showProblem));
	const reply = readRun(text);
	if (reply === null) return fail('no reply found');
	const existing = tree.panels.find((p) => p.prompt === id);
	const stale =
		existing !== undefined && existing.revision !== prompt.revision
			? existing
			: null;
	const kept =
		existing !== undefined && stale === null
			? existing.runs.filter((r) => r.run !== run)
			: [];
	const same = kept.find(
		(r) =>
			isDeepStrictEqual(r.crowd, reply.crowd) &&
			isDeepStrictEqual(r.familiarity, reply.familiarity) &&
			isDeepStrictEqual([...r.picks].sort(), sortedPicks(reply.picks)),
	);
	if (same !== undefined) {
		return fail(
			`run ${run} is the same as run ${same.run}: each panel member answers for itself`,
		);
	}
	const added = {
		run,
		seed: runSeed(id, prompt.revision, run),
		crowd: reply.crowd,
		familiarity: reply.familiarity,
		picks: reply.picks,
	};
	const value: unknown = JSON.parse(
		JSON.stringify({
			prompt: id,
			revision: prompt.revision,
			runs: [...kept, added].sort((a, b) => a.run - b.run),
		}),
	);
	const shaped = shapeTree([
		{ file, kind: 'panel', name: id, folder: '', value },
	]);
	if (shaped.problems.length > 0)
		return fail(...shaped.problems.map(showProblem));
	const built: PanelFile | undefined = shaped.tree.panels[0];
	if (built === undefined) return fail(`${file}: not a panel file`);
	const ids = membersOf(tree, prompt).map((m) => m.id);
	const mine = panelProblems(built, ids).filter((p) =>
		p.startsWith(`run ${run}:`),
	);
	if (mine.length > 0) return fail(...mine);
	writeWhole(dir, file, built);
	const lines = [
		`added run ${run} to ${file} (${built.runs.length} of 5 runs)`,
	];
	if (stale !== null && stale.runs.length > 0) {
		lines.push(
			`replaced a panel made for revision ${stale.revision} (runs ${stale.runs.map((r) => r.run).join(', ')} dropped)`,
		);
	}
	return { lines, ok: true };
}
