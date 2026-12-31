import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export interface Problem {
	file: string;
	at: string;
	message: string;
}

export type Kind =
	| 'sources'
	| 'days'
	| 'set'
	| 'prompt'
	| 'signals'
	| 'panel'
	| 'rarity'
	| 'sim'
	| 'checked';

export interface RawFile {
	file: string;
	kind: Kind;
	name: string;
	folder: string;
	value: unknown;
}

const FOLDER_KINDS: Record<string, Kind> = {
	sets: 'set',
	signals: 'signals',
	panel: 'panel',
	rarity: 'rarity',
	sim: 'sim',
	checked: 'checked',
};

export function standard(value: unknown): string {
	return `${JSON.stringify(value, null, '\t')}\n`;
}

export function showProblem(p: Problem): string {
	return p.at === ''
		? `${p.file}: ${p.message}`
		: `${p.file}: ${p.at}: ${p.message}`;
}

export function classify(
	file: string,
): { kind: Kind; name: string; folder: string } | null {
	if (file === 'sources.json') return { kind: 'sources', name: '', folder: '' };
	if (file === 'days.json') return { kind: 'days', name: '', folder: '' };
	const prompt = /^prompts\/([^/]+)\/([^/]+)\.json$/.exec(file);
	if (prompt?.[1] !== undefined && prompt[2] !== undefined) {
		return { kind: 'prompt', name: prompt[2], folder: prompt[1] };
	}
	const flat = /^([^/]+)\/([^/]+)\.json$/.exec(file);
	const folder = flat?.[1];
	const kind =
		folder !== undefined && Object.hasOwn(FOLDER_KINDS, folder)
			? FOLDER_KINDS[folder]
			: undefined;
	if (kind !== undefined && flat?.[2] !== undefined) {
		return { kind, name: flat[2], folder: '' };
	}
	return null;
}

export function readFiles(
	files: Record<string, string>,
	folder = 'content',
): {
	raw: RawFile[];
	problems: Problem[];
} {
	const raw: RawFile[] = [];
	const problems: Problem[] = [];
	for (const file of Object.keys(files).sort()) {
		const text = files[file] ?? '';
		const known = classify(file);
		if (known === null) {
			problems.push({ file, at: '', message: 'not a content file' });
			continue;
		}
		let value: unknown;
		try {
			value = JSON.parse(text);
		} catch (error) {
			const why = error instanceof Error ? error.message : String(error);
			problems.push({ file, at: '', message: `not JSON: ${why}` });
			continue;
		}
		raw.push({ file, ...known, value });
		if (text !== standard(value)) {
			problems.push({
				file,
				at: '',
				message: `not in the standard layout: run node tools/content/fmt.ts ${folder}/${file}`,
			});
		}
	}
	return { raw, problems };
}

export function listFiles(dir: string): Record<string, string> {
	const found: Record<string, string> = {};
	if (!existsSync(dir)) return found;
	const walk = (sub: string): void => {
		const here = join(dir, sub);
		for (const entry of readdirSync(here, { withFileTypes: true })) {
			const path = sub === '' ? entry.name : `${sub}/${entry.name}`;
			if (entry.isDirectory()) {
				if (sub === '' && (entry.name === 'cache' || entry.name === 'work')) {
					continue;
				}
				walk(path);
			} else if (entry.isFile() && entry.name.endsWith('.json')) {
				found[path] = readFileSync(join(dir, path), 'utf8');
			}
		}
	};
	walk('');
	return Object.fromEntries(
		Object.entries(found).sort(([a], [b]) => (a < b ? -1 : 1)),
	);
}
