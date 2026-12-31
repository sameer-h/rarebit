import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

export async function inFolder<T>(
	files: Record<string, string>,
	use: (dir: string) => T | Promise<T>,
): Promise<T> {
	const dir = mkdtempSync(join(tmpdir(), 'rarebit-content-'));
	try {
		for (const [file, text] of Object.entries(files)) {
			mkdirSync(dirname(join(dir, file)), { recursive: true });
			writeFileSync(join(dir, file), text);
		}
		return await use(dir);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}

export function read(dir: string, file: string): string | null {
	const path = join(dir, file);
	return existsSync(path) ? readFileSync(path, 'utf8') : null;
}

export function everything(dir: string): string[] {
	return readdirSync(dir, { recursive: true, withFileTypes: true })
		.filter((e) => e.isFile())
		.map((e) => join(e.parentPath, e.name).slice(dir.length + 1))
		.sort();
}
