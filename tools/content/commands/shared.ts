import {
	closeSync,
	mkdirSync,
	openSync,
	renameSync,
	rmSync,
	writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { standard } from '../tree.ts';
import type { Entity, Prompt, Tree } from '../types.ts';

export interface Out {
	lines: string[];
	ok: boolean;
}

export const fail = (...lines: string[]): Out => ({ lines, ok: false });

export function writeWhole(dir: string, file: string, value: unknown): void {
	const target = join(dir, file);
	const temporary = `${target}.${process.pid}.tmp`;
	mkdirSync(dirname(target), { recursive: true });
	try {
		writeFileSync(temporary, standard(value));
		renameSync(temporary, target);
	} catch (error) {
		rmSync(temporary, { force: true });
		throw error;
	}
}

export function findPrompt(tree: Tree, id: string): Prompt | Out {
	return tree.prompts.find((p) => p.id === id) ?? fail(`no such prompt: ${id}`);
}

export function isOut<T extends object>(found: T | Out): found is Out {
	return 'lines' in found;
}

export function setMembers(tree: Tree, id: string): Entity[] | null {
	const set = tree.sets.find((s) => s.id === id);
	if (set === undefined) return null;
	const members = [...set.entities];
	const seen = new Set(members.map((m) => m.id));
	for (const alsoId of set.also) {
		if (seen.has(alsoId)) continue;
		const found = tree.sets
			.flatMap((s) => s.entities)
			.find((e) => e.id === alsoId);
		if (found !== undefined) {
			members.push(found);
			seen.add(alsoId);
		}
	}
	return members;
}

export const spaced = (title: string): string => title.replaceAll('_', ' ');

export function locked(target: string, work: () => Out): Out {
	const lock = `${target}.lock`;
	mkdirSync(dirname(target), { recursive: true });
	try {
		closeSync(openSync(lock, 'wx'));
	} catch (error) {
		if ((error as { code?: string }).code !== 'EEXIST') throw error;
		return fail(
			`${target} is being changed by another run of this command; run them one at a time (remove ${lock} if no other run is going)`,
		);
	}
	try {
		return work();
	} finally {
		rmSync(lock, { force: true });
	}
}
