import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { checkSprite } from '../../tools/sprites/check.ts';
import { parseSprite } from '../../tools/sprites/spr.ts';
import { parsePalette } from '../../tools/theme/pal.ts';

const tiny = 'sprite t\nsize 2x2\nanchor 0,1\nframe f\nk5k5\n..k3\n';
test('parses size, anchor, frames and rows', () => {
	const s = parseSprite(tiny, 't.spr');
	assert.deepEqual([s.name, s.w, s.h, s.anchor], ['t', 2, 2, [0, 1]]);
	assert.deepEqual(s.frames[0]?.rows, [
		['k5', 'k5'],
		[null, 'k3'],
	]);
});
test('errors name the file and line', () => {
	assert.throws(
		() =>
			parseSprite(
				'sprite t\nsize 2x2\nanchor 0,1\nframe f\nk5k5\n..\n',
				't.spr',
			),
		/t\.spr:6/,
	);
	assert.throws(
		() =>
			parseSprite('sprite t\nsize 2x2\nanchor 0,1\nframe f\nk5k5\n', 't.spr'),
		/t\.spr.*2 rows/,
	);
	assert.throws(
		() => parseSprite(`${tiny}anim idle g:100\n`, 't.spr'),
		/t\.spr:7.*g/,
	);
	assert.throws(
		() => parseSprite(`${tiny}anim idle f:5\n`, 't.spr'),
		/t\.spr:7/,
	);
});
test('checkSprite reports unknown slots, too many colours and a bad anchor', () => {
	const p = parsePalette(readFileSync('themes/rarebit/palette.pal', 'utf8'));
	assert.deepEqual(checkSprite(parseSprite(tiny), p), []);
	assert.match(
		checkSprite(parseSprite(tiny.replace('k3', 'z9')), p).join('\n'),
		/z9/,
	);
	assert.match(
		checkSprite(parseSprite(tiny.replace('anchor 0,1', 'anchor 5,1')), p).join(
			'\n',
		),
		/anchor/,
	);
	const nine = 'sprite n\nsize 9x1\nanchor 0,0\nframe f\nk0k1k2k3k4k5b1b2b3\n';
	assert.match(
		checkSprite(parseSprite(nine), p).join('\n'),
		/more than 8 colours/,
	);
});
