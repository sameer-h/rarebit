import { checkLoaded, onlyFor, reachedFiles, touches } from '../rules.ts';
import { classify, listFiles, showProblem } from '../tree.ts';
import type { Out } from './shared.ts';

export type CheckArgs =
	{ verb: 'check'; dir: string; only: string[] | null } | { verb: 'usage' };

export function checkArgs(args: string[]): CheckArgs {
	const at = args.indexOf('--only');
	const before = at === -1 ? args : args.slice(0, at);
	if (before.length > 1) return { verb: 'usage' };
	const dir = before[0] ?? 'content';
	if (at === -1) return { verb: 'check', dir, only: null };
	const only = args.slice(at + 1);
	if (only.length === 0 || only.some((n) => n.startsWith('--'))) {
		return { verb: 'usage' };
	}
	return { verb: 'check', dir, only };
}

export function checkCommand(dir: string, only: string[] | null): Out {
	if (only !== null) {
		const known = new Set<string>();
		for (const file of Object.keys(listFiles(dir))) {
			const found = classify(file);
			if (found?.kind === 'set' || found?.kind === 'prompt') {
				known.add(found.name);
			}
		}
		const unknown = only.filter((name) => !known.has(name));
		if (unknown.length > 0) {
			return {
				lines: unknown.map((name) => `no set or prompt named ${name}`),
				ok: false,
			};
		}
	}
	const { tree, problems } = checkLoaded(dir, only ?? undefined);
	if (only === null) {
		const lines = problems.map(showProblem);
		if (problems.length > 0) {
			return {
				lines: [...lines, `content: ${problems.length} problems`],
				ok: false,
			};
		}
		const ready = tree.prompts.filter((p) => p.status === 'ready').length;
		return {
			lines: [`content ok: ${tree.prompts.length} prompts, ${ready} ready`],
			ok: true,
		};
	}
	const mine = onlyFor(problems, only, reachedFiles(tree, only));
	const names = only.join(', ');
	if (mine.length > 0) {
		return {
			lines: [
				...mine.map(showProblem),
				`content: ${mine.length} problems for ${names}`,
			],
			ok: false,
		};
	}
	const rest = problems.length;
	const skipped = tree.prompts.some((p) => !touches(tree, p, only));
	const notes = [
		...(rest > 0 ? [`${rest} problems in other files`] : []),
		...(skipped ? ['other prompts not checked'] : []),
	];
	return {
		lines: [
			`content ok for ${names}${notes.length > 0 ? ` (${notes.join(', ')})` : ''}`,
		],
		ok: true,
	};
}
