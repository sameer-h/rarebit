import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { inks, semantic } from '../../themes/rarebit/theme.ts';
import { paletteCss } from '../../tools/theme/css.ts';
import { parsePalette } from '../../tools/theme/pal.ts';

const p = parsePalette(
	readFileSync('themes/rarebit/palette.pal', 'utf8'),
	'palette.pal',
);
test('CSS has a default block and one block per stage and round', () => {
	const css = paletteCss(p, semantic, inks);
	assert.equal(css.match(/\[data-stage="/g)?.length, 8);
	assert.match(css, /:root\s*\{/);
	const hard0 = css.slice(css.indexOf('[data-stage="0"][data-round="hard"]'));
	assert.match(hard0.slice(0, hard0.indexOf('}')), /--k5:\s*#f5a420/);
	assert.match(css, /--fg:\s*var\(--k5\)/);
	assert.match(css, /--level-8:\s*var\(--b8\)/);
	assert.match(hard0.slice(0, hard0.indexOf('}')), /--dim:\s*#bf821c/);
	const hard2 = css.slice(css.indexOf('[data-stage="2"][data-round="hard"]'));
	assert.match(hard2.slice(0, hard2.indexOf('}')), /--dim:\s*var\(--k3\)/);
});
