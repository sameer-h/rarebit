import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { parsePalette } from '../../tools/theme/pal.ts';

const text = readFileSync('themes/rarebit/palette.pal', 'utf8');
test('parses 20 slots with their colours', () => {
	const p = parsePalette(text, 'palette.pal');
	assert.equal(p.slots.size, 20);
	assert.equal(p.slots.get('k0'), '#09100d');
	assert.equal(p.slots.get('b8'), '#fef3e7');
	assert.equal(p.slots.get('a2'), '#f5a420');
	assert.deepEqual(p.allowed.hard[0], ['k0', 'a2']);
	assert.equal(p.overrides.length, 3);
});
test('errors name the file and line', () => {
	assert.throws(
		() => parsePalette('ramp k 0 #09100d\nramp q zero #fff', 'x.pal'),
		/x\.pal:2/,
	);
	assert.throws(
		() => parsePalette('ramp k 0 #09100d\nstage 0 standard k0 k9', 'x.pal'),
		/x\.pal:2.*k9/,
	);
	assert.throws(
		() => parsePalette('ramp k 0 #09100d #zzzzzz', 'x.pal'),
		/x\.pal:1/,
	);
});
