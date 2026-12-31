import assert from 'node:assert/strict';
import { test } from 'node:test';
import { shareText } from '../../src/core/share.ts';
import { strings } from '../../src/theme.ts';

test('the share text is a header line and one glyph per prompt', () => {
	assert.equal(
		shareText({
			name: 'Rarebit',
			number: 12,
			round: 'Hard',
			bits: [8, 1, 0, 3, 7, 8],
			relaxed: null,
		}),
		'Rarebit #12 · Hard · 27/48\n█▁·▃▇█',
	);
});
test('a relaxed round says so on the header line', () => {
	assert.equal(
		shareText({
			name: 'Rarebit',
			number: 3,
			round: 'Standard',
			bits: [1, 1, 2, 0, 0, 5],
			relaxed: 'relaxed',
		}),
		'Rarebit #3 · Standard · 9/48 · relaxed\n▁▁▂··▅',
	);
});
test('the theme names both rounds and the relaxed mark', () => {
	assert.deepEqual(strings.roundName, { standard: 'Standard', hard: 'Hard' });
	assert.equal(strings.relaxedMark, 'relaxed');
});
