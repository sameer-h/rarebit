import { join } from 'node:path';
import { fingerprint } from '../pack.ts';
import { loadTree } from '../shape.ts';
import { showProblem } from '../tree.ts';
import { fail, locked, type Out, setMembers, writeWhole } from './shared.ts';

export function mark(
	dir: string,
	set: string,
	ids: string[],
	today: string,
): Out {
	return locked(join(dir, `checked/${set}.json`), () =>
		markLocked(dir, set, ids, today),
	);
}

function markLocked(
	dir: string,
	set: string,
	ids: string[],
	today: string,
): Out {
	const { tree, problems } = loadTree(dir);
	const unreadable = problems.filter(
		(p) =>
			p.file === `checked/${set}.json` &&
			!p.message.startsWith('not in the standard layout'),
	);
	if (unreadable.length > 0) return fail(...unreadable.map(showProblem));
	const members = setMembers(tree, set);
	if (members === null) return fail(`no such set: ${set}`);
	const byId = new Map(members.map((m) => [m.id, m]));
	const chosen =
		ids.length === 1 && ids[0] === '--all' ? [...byId.keys()] : ids;
	if (chosen.length === 0) return fail('no ids to mark');
	const strangers = chosen.filter((id) => !byId.has(id));
	if (strangers.length > 0) {
		return fail(...strangers.map((id) => `${id} is not in ${set}`));
	}
	const marks = new Map(
		Object.entries(tree.checks.find((c) => c.set === set)?.checked ?? {}),
	);
	for (const id of chosen) {
		const entity = byId.get(id);
		if (entity === undefined) continue;
		marks.set(id, fingerprint(entity));
		for (const prompt of tree.prompts) {
			if (prompt.set === set && Object.hasOwn(prompt.shown, id)) {
				marks.set(`${id}@${prompt.id}`, fingerprint(entity, prompt.shown[id]));
			}
		}
	}
	writeWhole(dir, `checked/${set}.json`, {
		set,
		date: today,
		checked: Object.fromEntries(marks),
	});
	return {
		lines: [`marked ${chosen.length} in checked/${set}.json`],
		ok: true,
	};
}
