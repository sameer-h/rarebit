import assert from 'node:assert/strict';
import { test } from 'node:test';
import { linkCount, linksUrl } from '../../tools/content/linkshere.ts';
import { answering } from './fake-http.ts';

const pages = (count: number, first: number, next?: string): string =>
	JSON.stringify({
		...(next === undefined ? {} : { continue: { lhcontinue: next } }),
		query: {
			pages: [
				{
					pageid: 1,
					title: 'Brainfuck',
					linkshere: Array.from({ length: count }, (_, i) => ({
						pageid: first + i,
					})),
				},
			],
		},
	});

test('the links url asks the Esolang wiki for main-namespace pages that link to a title', () => {
	assert.equal(
		linksUrl('HQ9+'),
		'https://esolangs.org/w/api.php?action=query&format=json&formatversion=2&prop=linkshere&lhprop=pageid&lhnamespace=0&lhlimit=500&redirects=1&titles=HQ9%2B',
	);
	assert.equal(
		linksUrl('HQ9+', '0|123'),
		'https://esolangs.org/w/api.php?action=query&format=json&formatversion=2&prop=linkshere&lhprop=pageid&lhnamespace=0&lhlimit=500&redirects=1&titles=HQ9%2B&lhcontinue=0%7C123',
	);
});

test('the link count follows lhcontinue through two pages of results', async () => {
	const { http, asked } = answering((url) => {
		if (url === linksUrl('Brainfuck')) return pages(500, 1, '0|501');
		if (url === linksUrl('Brainfuck', '0|501')) return pages(120, 501);
		return null;
	});
	assert.equal(await linkCount(http, 'Brainfuck'), 620);
	assert.deepEqual(asked, [
		linksUrl('Brainfuck'),
		linksUrl('Brainfuck', '0|501'),
	]);
});

test('the link count stops at 5000 and asks for no more', async () => {
	const { http, asked } = answering((url) => {
		const at = asked.length;
		return url.startsWith('https://esolangs.org/') && at <= 20
			? pages(500, at * 500, `0|${at}`)
			: null;
	});
	assert.equal(await linkCount(http, 'Brainfuck'), 5000);
	assert.equal(asked.length, 10);
});

test('the link count of a page that does not exist is null', async () => {
	const { http } = answering(() =>
		JSON.stringify({
			query: { pages: [{ title: 'Nonesuch', missing: true }] },
		}),
	);
	assert.equal(await linkCount(http, 'Nonesuch'), null);
});

test('a page nothing links to counts 0', async () => {
	const { http } = answering(() =>
		JSON.stringify({ query: { pages: [{ pageid: 9, title: 'Lonely' }] } }),
	);
	assert.equal(await linkCount(http, 'Lonely'), 0);
});
