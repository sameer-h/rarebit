import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { gamePages, reviewPages } from '../../src/pages.ts';
import { ROUTES } from '../../tools/routes.ts';

test('the routes are home, the game pages, the review index, then the review pages', () => {
	assert.deepEqual(
		ROUTES.map((r) => r.path),
		[
			'/',
			...gamePages.map((p) => p.path),
			'/about/',
			'/404.html',
			'/review.html',
			...reviewPages.map((p) => p.path),
		],
	);
	assert.deepEqual(
		reviewPages.map((p) => p.title),
		['Gallery', 'Audition', 'World', 'Play layout'],
	);
	for (const page of reviewPages) {
		assert.ok(page.title.length > 0, page.path);
		assert.ok(page.about.length > 0, page.path);
	}
});

test('the review index offers a way to every review page, and the home page a card per round', () => {
	const review = readFileSync('src/dev/review/Review.tsx', 'utf8');
	assert.ok(review.includes('reviewPages.map'), 'one link per review page');
	assert.ok(review.includes('href={page.path}'), 'each link goes to its page');
	assert.ok(review.includes('id="review"'), 'the element pictures scroll to');
	const home = readFileSync('src/ui/game/Home.tsx', 'utf8');
	assert.ok(home.includes('gamePages'), 'one card per game page');
	assert.ok(home.includes('cardOf('), 'each card is drawn from its slot');
});
