import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { passagesOf, passagesWith } from '../../tools/content/passages.ts';
import { articleText } from '../../tools/content/wikipedia.ts';
import { scripted } from './fake-http.ts';

const TEXT = [
	'First paragraph before any heading.',
	'',
	'Second paragraph, still the opening.',
	'== Running time ==',
	'It runs in O(n log n) time on average.',
	'',
	'',
	'=== Worst case ===',
	'Bentley and Sedgewick showed a quadratic case.',
	'== Logarithms ==',
	'The logarithm of a number is unrelated.',
].join('\n');

test('an article is split into its paragraphs under their nearest heading', () => {
	assert.deepEqual(passagesOf(TEXT), [
		{ heading: '', text: 'First paragraph before any heading.' },
		{ heading: '', text: 'Second paragraph, still the opening.' },
		{
			heading: 'Running time',
			text: 'It runs in O(n log n) time on average.',
		},
		{
			heading: 'Worst case',
			text: 'Bentley and Sedgewick showed a quadratic case.',
		},
		{
			heading: 'Logarithms',
			text: 'The logarithm of a number is unrelated.',
		},
	]);
	assert.deepEqual(passagesOf(''), []);
});

test('every term must be in the passage, in any order, ignoring case', () => {
	assert.deepEqual(
		passagesWith(TEXT, ['sedgewick', 'BENTLEY']).map((p) => p.heading),
		['Worst case'],
	);
	assert.deepEqual(passagesWith(TEXT, ['bentley', 'nobody']), []);
});

test('a term with punctuation matches the words it folds to', () => {
	assert.deepEqual(
		passagesWith(TEXT, ['n log n']).map((p) => p.heading),
		['Running time'],
	);
	assert.deepEqual(
		passagesWith(TEXT, ['O(n log n)']).map((p) => p.heading),
		['Running time'],
	);
});

test('a term matches whole words only', () => {
	assert.deepEqual(
		passagesWith(TEXT, ['log']).map((p) => p.heading),
		['Running time'],
	);
	assert.deepEqual(
		passagesWith(TEXT, ['logarithm']).map((p) => p.heading),
		['Logarithms'],
	);
	assert.deepEqual(passagesWith(TEXT, ['paragrap']), []);
});

test('no terms, or a term with no letters or digits, finds nothing', () => {
	assert.deepEqual(passagesWith(TEXT, []), []);
	assert.deepEqual(passagesWith(TEXT, ['?!']), []);
	assert.deepEqual(passagesWith(TEXT, ['paragraph', '  ']), []);
});

test('on a recorded article, the opening paragraph is found by what it says', async () => {
	const { http } = scripted([
		readFileSync('tests/fixtures/content/api/article-found.json', 'utf8'),
	]);
	const article = await articleText(http, 'Stooge sort');
	assert.ok(article);
	const found = passagesWith(article.text, ['recursive', 'sorting algorithm']);
	assert.equal(found.length, 1);
	assert.equal(found[0]?.heading, '');
	assert.ok(found[0]?.text.startsWith('Stooge sort is a recursive sorting'));
	assert.deepEqual(
		passagesWith(article.text, ['Rivest', 'Stein']).map((p) => p.heading),
		['Sources'],
	);
});
