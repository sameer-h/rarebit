import {
	checkFile,
	daysFile,
	panelFile,
	rarityFile,
	signalsFile,
	simFile,
} from './shapes/data.ts';
import { bad, type Ctx, item } from './shapes/kit.ts';
import { prompt } from './shapes/prompt.ts';
import { answerSet, source } from './shapes/set.ts';
import { listFiles, type Problem, type RawFile, readFiles } from './tree.ts';
import type { Tree } from './types.ts';

function shapeSources(raw: RawFile, tree: Tree, out: Problem[]): void {
	const c: Ctx = { file: raw.file, problems: [] };
	if (!Array.isArray(raw.value)) {
		bad(c, '', 'must be a list');
	} else {
		const seen: string[] = [];
		raw.value.forEach((v: unknown, i) => {
			const before = c.problems.length;
			const found = source(c, v, item('', i));
			if (found.id !== '' && seen.includes(found.id)) {
				bad(c, `${item('', i)}.id`, 'repeats an earlier source');
			}
			seen.push(found.id);
			if (c.problems.length === before) tree.sources.push(found);
		});
	}
	out.push(...c.problems);
}

export function shapeTree(raw: RawFile[]): { tree: Tree; problems: Problem[] } {
	const tree: Tree = {
		sources: [],
		sets: [],
		prompts: [],
		signals: [],
		panels: [],
		rarity: [],
		sims: [],
		checks: [],
		days: null,
	};
	const problems: Problem[] = [];
	for (const r of raw) {
		if (r.kind === 'sources') {
			shapeSources(r, tree, problems);
			continue;
		}
		const c: Ctx = { file: r.file, problems: [] };
		const ok = (): boolean => c.problems.length === 0;
		switch (r.kind) {
			case 'set': {
				const v = answerSet(c, r.value, r.name);
				if (ok()) tree.sets.push(v);
				break;
			}
			case 'prompt': {
				const v = prompt(c, r.value, r.name, r.folder);
				if (ok()) tree.prompts.push(v);
				break;
			}
			case 'signals': {
				const v = signalsFile(c, r.value, r.name);
				if (ok()) tree.signals.push(v);
				break;
			}
			case 'panel': {
				const v = panelFile(c, r.value, r.name);
				if (ok()) tree.panels.push(v);
				break;
			}
			case 'rarity': {
				const v = rarityFile(c, r.value, r.name);
				if (ok()) tree.rarity.push(v);
				break;
			}
			case 'sim': {
				const v = simFile(c, r.value, r.name);
				if (ok()) tree.sims.push(v);
				break;
			}
			case 'checked': {
				const v = checkFile(c, r.value, r.name);
				if (ok()) tree.checks.push(v);
				break;
			}
			case 'days': {
				const v = daysFile(c, r.value);
				if (ok()) tree.days = v;
				break;
			}
		}
		problems.push(...c.problems);
	}
	return { tree, problems };
}

export function loadTree(dir: string): { tree: Tree; problems: Problem[] } {
	const { raw, problems: readProblems } = readFiles(listFiles(dir), dir);
	const { tree, problems: shapeProblems } = shapeTree(raw);
	const problems = [...readProblems, ...shapeProblems].sort((a, b) =>
		a.file < b.file ? -1 : a.file > b.file ? 1 : 0,
	);
	return { tree, problems };
}
