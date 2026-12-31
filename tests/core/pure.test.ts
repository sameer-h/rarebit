import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';
import { test } from 'node:test';

function walk(dirs: string[]): [string, string][] {
	const out: [string, string][] = [];
	const visit = (dir: string) => {
		if (!existsSync(dir)) return;
		for (const entry of readdirSync(dir, { withFileTypes: true })) {
			const path = join(dir, entry.name);
			if (entry.isDirectory()) visit(path);
			else if (/\.tsx?$/.test(entry.name))
				out.push([path, readFileSync(path, 'utf8')]);
		}
	};
	for (const dir of dirs) visit(dir);
	return out.sort(([a], [b]) => a.localeCompare(b));
}

test('core and ports import only each other and use no ambient time, randomness, storage or page', () => {
	const files = walk(['src/core', 'src/ports']);
	assert.ok(files.length > 0);
	for (const [file, text] of files) {
		for (const m of text.matchAll(/from\s+'([^']+)'/g)) {
			const spec = m[1] ?? '';
			const target = normalize(join(dirname(file), spec));
			assert.ok(
				spec.startsWith('.') && /^src\/(core|ports)\//.test(target),
				`${file} imports ${spec}`,
			);
		}
		assert.doesNotMatch(
			text,
			/\b(Date\.now|performance|Math\.random|localStorage|sessionStorage|window|document|navigator|setTimeout|setInterval|process)\b/,
			file,
		);
		assert.doesNotMatch(text, /new Date\(\s*\)/, file);
	}
});

test('Round and Stage are defined in one place', () => {
	const hits = walk(['src', 'tools', 'themes', 'tests'])
		.filter(([, text]) => /\btype (Round|Stage)\s*=/.test(text))
		.map(([file]) => file);
	assert.deepEqual(hits, ['src/core/types.ts']);
});
