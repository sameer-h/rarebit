import { existsSync, readFileSync } from 'node:fs';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import { classify, listFiles, standard } from '../tree.ts';
import { type Out, writeWhole } from './shared.ts';

function inside(root: string, path: string): string | null {
	const rel = relative(root, path);
	return rel === '' || rel.startsWith('..') || isAbsolute(rel)
		? null
		: rel.split(sep).join('/');
}

function named(
	dir: string,
	names: string[],
): { files: string[]; refused: string[] } {
	const root = resolve(dir);
	const files = new Set<string>();
	const refused: string[] = [];
	for (const name of names) {
		const rel =
			inside(root, resolve(name)) ?? inside(root, resolve(root, name));
		if (rel === null) {
			refused.push(`outside the content folder: ${name}`);
		} else if (!rel.endsWith('.json') || classify(rel) === null) {
			refused.push(`not a content file: ${name}`);
		} else if (!existsSync(resolve(root, rel))) {
			refused.push(`no such file: ${name}`);
		} else {
			try {
				JSON.parse(readFileSync(resolve(root, rel), 'utf8'));
				files.add(rel);
			} catch {
				refused.push(`not valid JSON: ${name}`);
			}
		}
	}
	return { files: [...files].sort(), refused };
}

export function fmt(dir: string, names?: string[]): Out {
	const lines: string[] = [];
	let ok = true;
	let wanted: string[] | null = null;
	if (names !== undefined) {
		const { files, refused } = named(dir, names);
		if (refused.length > 0) return { lines: refused, ok: false };
		wanted = files;
	}
	for (const [file, text] of Object.entries(listFiles(dir))) {
		if (wanted !== null && !wanted.includes(file)) continue;
		let value: unknown;
		try {
			value = JSON.parse(text);
		} catch {
			lines.push(`${file}: not JSON`);
			ok = false;
			continue;
		}
		if (text === standard(value)) continue;
		writeWhole(dir, file, value);
		lines.push(`rewrote ${file}`);
	}
	return { lines: lines.length === 0 ? ['nothing to rewrite'] : lines, ok };
}
