import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fetchCommand, fetchUsage } from '../../tools/content/commands.ts';
import { searchUrl, textSearch } from '../../tools/content/textsearch.ts';
import { answering } from './fake-http.ts';

const reply = (hits: { title: string; snippet: string }[]): string =>
	JSON.stringify({ query: { search: hits } });

const HITS = [
	{
		title: 'Dialog element',
		snippet:
			'The <span class="searchmatch">dialog</span> <span class="searchmatch">element</span> &quot;opens&quot; a\n  box &amp; waits',
	},
	{ title: 'HTML', snippet: 'plain   words' },
];

test('the search url asks for twenty main-namespace hits with snippets and passes the words on as given', () => {
	assert.equal(
		searchUrl('"dialog element" HTML'),
		'https://en.wikipedia.org/w/api.php?action=query&format=json&formatversion=2&list=search&srsearch=%22dialog%20element%22%20HTML&srnamespace=0&srlimit=20&srprop=snippet',
	);
	assert.ok(
		searchUrl('x', 'esolang').startsWith('https://esolangs.org/w/api.php?'),
	);
});

test('text hits have their tags removed, entities decoded and white space collapsed', async () => {
	const { http } = answering(() => reply(HITS));
	assert.deepEqual(await textSearch(http, 'dialog'), [
		{
			title: 'Dialog element',
			snippet: 'The dialog element "opens" a box & waits',
		},
		{ title: 'HTML', snippet: 'plain words' },
	]);
});

test('the text command prints each hit as title and snippet, in the wiki order', async () => {
	const { http } = answering(() => reply(HITS));
	assert.deepEqual(await fetchCommand(http, 'text', ['dialog']), {
		out: 'Dialog element: The dialog element "opens" a box & waits\nHTML: plain words',
		error: null,
	});
});

test('the text command passes a quoted phrase on unchanged, and joins loose words with a space', async () => {
	const { http, asked } = answering(() => reply(HITS));
	await fetchCommand(http, 'text', ['"dialog element" HTML']);
	await fetchCommand(http, 'text', ['named', 'after']);
	assert.equal(asked[0], searchUrl('"dialog element" HTML'));
	assert.equal(asked[1], searchUrl('named after'));
});

test('the text command says so when nothing matches', async () => {
	const { http } = answering(() => reply([]));
	assert.deepEqual(await fetchCommand(http, 'text', ['zzz qqq']), {
		out: null,
		error: 'no article\'s text matches "zzz qqq"',
	});
});

test('text --from esolang goes to the Esolang wiki, and an unknown wiki is refused', async () => {
	const { http, asked } = answering(() => reply(HITS));
	await fetchCommand(http, 'text', ['--from', 'esolang', 'quine']);
	assert.deepEqual(asked, [searchUrl('quine', 'esolang')]);
	assert.ok(asked[0]?.startsWith('https://esolangs.org/w/api.php?'));
	const other = await fetchCommand(http, 'text', ['--from', 'nonsense', 'x']);
	assert.equal(other?.out, null);
	assert.match(other?.error ?? '', /unknown wiki "nonsense".*en.*esolang/);
	assert.equal(
		await fetchCommand(http, 'text', ['--from', 'esolang']),
		undefined,
	);
});

test('text is listed in the usage after find', () => {
	const lines = fetchUsage();
	const at = lines.findIndex((l) => l.startsWith('find '));
	assert.equal(lines[at + 1], 'text "<words>"');
});
