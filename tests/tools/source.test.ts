import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

function walk(dir: string, out: string[] = []): string[] {
	if (!existsSync(dir)) return out;
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		const path = join(dir, entry.name);
		if (entry.isDirectory()) {
			if (path !== join('src', 'generated')) walk(path, out);
		} else if (/\.(tsx?|css)$/.test(entry.name)) out.push(path);
	}
	return out;
}

test('no source file holds an invisible character: they are written as escapes', () => {
	const files = ['src', 'tests', 'tools', 'themes'].flatMap((dir) => walk(dir));
	assert.ok(files.length > 50, `found ${files.length} files`);
	for (const file of files)
		assert.doesNotMatch(readFileSync(file, 'utf8'), /\p{Cf}/u, file);
});
