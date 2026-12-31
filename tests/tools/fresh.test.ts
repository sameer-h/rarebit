import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
	cpSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	rmSync,
	symlinkSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';

test('the generator runs in a tree that has no generated files yet', () => {
	const listed = spawnSync(
		'git',
		[
			'ls-files',
			'-co',
			'--exclude-standard',
			'tools',
			'themes',
			'src',
			'content/sources.json',
		],
		{ encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
	);
	assert.equal(listed.status, 0, listed.stderr);
	const dir = mkdtempSync(join(tmpdir(), 'rb-fresh-'));
	try {
		for (const file of listed.stdout.split('\n')) {
			if (file === '' || !existsSync(file)) continue;
			mkdirSync(dirname(join(dir, file)), { recursive: true });
			cpSync(file, join(dir, file));
		}
		symlinkSync(resolve('node_modules'), join(dir, 'node_modules'));
		assert.equal(existsSync(join(dir, 'src/generated')), false);
		const run = spawnSync('node', ['tools/generate.ts'], {
			cwd: dir,
			encoding: 'utf8',
		});
		assert.equal(run.status, 0, run.stderr.slice(0, 600));
		for (const made of [
			'src/generated/places/fields.ts',
			'src/generated/head.ts',
			'public/favicon.svg',
			'public/share.png',
		])
			assert.ok(existsSync(join(dir, made)), made);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});
