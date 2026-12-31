import assert from 'node:assert/strict';
import {
	lstatSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { after, beforeEach } from 'node:test';
import { collect } from '../../tools/shots-collect.ts';

const dir = mkdtempSync(join(tmpdir(), 'shots-collect-'));
const from = join(dir, 'from');
const to = join(dir, 'to');
after(() => rmSync(dir, { recursive: true, force: true }));
beforeEach(() => {
	rmSync(from, { recursive: true, force: true });
	rmSync(to, { recursive: true, force: true });
	mkdirSync(from);
	mkdirSync(to);
	for (const f of ['a.png', 'b.png', 'notes.txt'])
		writeFileSync(join(from, f), 'x');
	for (const f of ['old.png', 'keep.txt']) writeFileSync(join(to, f), 'x');
});

test('collect replaces the pictures and leaves other files alone', () => {
	assert.equal(collect(from, to), 2);
	assert.deepEqual(readdirSync(to).sort(), ['a.png', 'b.png', 'keep.txt']);
});

test('collect replaces a link in the destination instead of writing through it', () => {
	const outside = join(dir, 'outside.txt');
	writeFileSync(outside, 'keep me');
	rmSync(join(to, 'a.png'), { force: true });
	symlinkSync(outside, join(to, 'a.png'));
	assert.equal(collect(from, to), 2);
	assert.equal(readFileSync(outside, 'utf8'), 'keep me');
	assert.ok(lstatSync(join(to, 'a.png')).isFile());
});

test('collect creates the destination and refuses a missing source', () => {
	assert.equal(collect(from, join(dir, 'new', 'deeper')), 2);
	assert.throws(() => collect(join(dir, 'missing'), to));
});
