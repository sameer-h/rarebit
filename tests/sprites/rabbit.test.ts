import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { loadSprites } from '../../tools/sprites/build.ts';
import { checkSprite } from '../../tools/sprites/check.ts';
import { parsePalette } from '../../tools/theme/pal.ts';

const p = parsePalette(readFileSync('themes/rarebit/palette.pal', 'utf8'));
const sprites = loadSprites('themes/rarebit/sprites');

test('the rabbit is a valid 32×32 sprite that reads in two colours', () => {
	const s = sprites.find((x) => x.name === 'rabbit');
	assert.ok(s, 'a sprite named rabbit');
	assert.deepEqual([s.w, s.h, s.frames.map((f) => f.name)], [32, 32, ['idle']]);
	assert.deepEqual(checkSprite(s, p), []);
	const frame = s.frames[0];
	assert.ok(frame);
	const cells = frame.rows.flat();
	const filled = cells.filter((c) => c !== null).length / cells.length;
	assert.ok(filled >= 0.2 && filled <= 0.7, `filled ${filled}`);
	assert.ok(cells.includes('k0'), 'needs a k0 eye so it reads in two colours');
	assert.equal(s.anchor[1], 31);
	assert.ok(frame.rows[31]?.some((c) => c !== null));
});

test('the candidates that were not chosen no longer ship', () => {
	assert.deepEqual(
		sprites.map((s) => s.name).filter((n) => n.startsWith('rabbit')),
		['rabbit'],
	);
});
