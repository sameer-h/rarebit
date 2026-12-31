import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	HYPHEN_JOIN_LIMIT,
	longestUnbreakableRun,
	noBreakHyphens,
	pageTitle,
} from '../../src/ui/text.ts';

const WJ = '\u2060';

test('joins a word across its hyphen', () => {
	assert.equal(noBreakHyphens('co-founder'), `co-${WJ}founder`);
	assert.equal(
		noBreakHyphens('x86-64 and B-tree'),
		`x86-${WJ}64 and B-${WJ}tree`,
	);
});

test('leaves spaced, trailing, leading and absent hyphens alone', () => {
	for (const s of ['a - b', 'well-', '-ish', 'no hyphens here'])
		assert.equal(noBreakHyphens(s), s);
});

test('is idempotent', () => {
	for (const s of ['co-founder', 'x86-64 and B-tree', 'a-b-c', 'a - b']) {
		const once = noBreakHyphens(s);
		assert.equal(noBreakHyphens(once), once);
	}
});

test('a page title keeps the dot with the page name when it wraps', () => {
	assert.equal(pageTitle('Name', 'gallery'), 'Name \u00b7\u00a0gallery');
});

test('a short hyphenated compound stays whole and a long one may break after a hyphen', () => {
	assert.equal(HYPHEN_JOIN_LIMIT, 20);
	assert.equal(noBreakHyphens('quick-sort'), `quick-${WJ}sort`);
	const long = 'Computing-Tabulating-Recording';
	assert.equal(noBreakHyphens(long), long);
	assert.equal(noBreakHyphens(`${long} Co`), `${long} Co`);
	assert.equal(
		noBreakHyphens('a-b-c-d-e-f-g-h-i-j'),
		`a-${WJ}b-${WJ}c-${WJ}d-${WJ}e-${WJ}f-${WJ}g-${WJ}h-${WJ}i-${WJ}j`,
	);
});

test('the longest run the page will not break', () => {
	assert.equal(longestUnbreakableRun('quick-sort is a sort'), 'quick-sort');
	assert.equal(
		longestUnbreakableRun('Computing-Tabulating-Recording Company'),
		'Tabulating-',
	);
	assert.equal(longestUnbreakableRun(''), '');
	assert.equal(longestUnbreakableRun('a bb ccc'), 'ccc');
});
