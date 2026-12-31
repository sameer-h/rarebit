import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
	views,
	viewsUrl,
	window12,
	yearly,
} from '../../tools/content/pageviews.ts';
import {
	parseTags,
	tagCounts,
	tagsUrl,
} from '../../tools/content/stackexchange.ts';
import {
	isEdition,
	items,
	itemsUrl,
	parseItems,
	parseRows,
	search,
	sparql,
} from '../../tools/content/wikidata.ts';
import {
	articleText,
	articleUrl,
	categoryMembers,
	pageLinks,
	summary,
} from '../../tools/content/wikipedia.ts';
import { scripted, sent } from './fake-http.ts';

const fixture = (name: string): string =>
	readFileSync(`tests/fixtures/content/api/${name}`, 'utf8');

const WINDOW = { from: '2025-12', to: '2026-11' };

test('the recorded items are read', () => {
	const description = parseItems(fixture('items.json'))[0]?.description;
	assert.equal(description, 'divide and conquer sorting algorithm');
	const found = parseItems(fixture('items.json'));
	assert.equal(found.length, 2);
	const [quicksort, microsoft] = found;
	assert.equal(quicksort?.id, 'Q486598');
	assert.equal(quicksort?.label, 'quicksort');
	assert.deepEqual(quicksort?.aliases, ['partition-exchange sort']);
	assert.equal(quicksort?.wiki, 'Quicksort');
	assert.equal(quicksort?.langs, 50);
	assert.equal(quicksort?.redirect, null);
	assert.equal(microsoft?.id, 'Q2283');
	assert.equal(microsoft?.langs, 167);
});

test("a merged item keeps the id it was asked by and the target's data", async () => {
	const found = parseItems(fixture('items-redirect.json'));
	assert.equal(found.length, 2);
	assert.equal(found[0]?.redirect, null);
	assert.deepEqual(found[1], {
		id: 'Q17000000',
		redirect: 'Q15580155',
		label: 'Grevillea newbeyi',
		description: found[1]?.description ?? null,
		aliases: found[1]?.aliases ?? [],
		langs: 5,
		wiki: 'Grevillea newbeyi',
	});
	const { http } = scripted([fixture('items-redirect.json')]);
	const asked = await items(http, ['Q17000000', 'Q486598']);
	assert.deepEqual(
		asked.map((item) => item.id),
		['Q17000000', 'Q486598'],
	);
	assert.equal(asked[0]?.redirect, 'Q15580155');
});

test('an item without a label, aliases or an English page is read with blanks', () => {
	const text = JSON.stringify({
		entities: { Q1: { id: 'Q1', sitelinks: { dewiki: { title: 'X' } } } },
	});
	assert.deepEqual(parseItems(text), [
		{
			id: 'Q1',
			redirect: null,
			label: null,
			description: null,
			aliases: [],
			langs: 1,
			wiki: null,
		},
	]);
});

test('a reply that is not the expected shape gives nothing', () => {
	for (const text of [
		'',
		'nope',
		'[]',
		'{}',
		'{"entities":[]}',
		'{"entities":3}',
	]) {
		assert.deepEqual(parseItems(text), []);
		assert.deepEqual(parseRows(text), []);
	}
	assert.equal(yearly('{"items":3}', WINDOW), 0);
	assert.equal(yearly('nope', WINDOW), 0);
	assert.equal(parseTags('nope').counts.size, 0);
});

test('a sitelink key counts as an edition by its name', () => {
	for (const site of ['enwiki', 'simplewiki', 'zh_min_nanwiki'])
		assert.equal(isEdition(site), true);
	for (const site of [
		'commonswiki',
		'enwikiquote',
		'wikidatawiki',
		'specieswiki',
		'metawiki',
		'sourceswiki',
		'mediawikiwiki',
		'incubatorwiki',
		'foundationwiki',
		'outreachwiki',
		'wikimaniawiki',
		'wikifunctionswiki',
	])
		assert.equal(isEdition(site), false);
});

test('the address for items', () => {
	assert.equal(
		itemsUrl(['Q486598', 'Q2283']),
		'https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&formatversion=2&props=labels%7Cdescriptions%7Caliases%7Csitelinks&languages=en&ids=Q486598%7CQ2283',
	);
});

test('a missing id is dropped and the rest of the batch asked again', async () => {
	const { http, asked } = scripted([
		fixture('items-missing.json'),
		fixture('items.json'),
	]);
	const found = await items(http, ['Q486598', 'Q99999999999', 'Q2283']);
	assert.equal(asked.length, 2);
	assert.ok(asked[0]?.includes('Q99999999999'));
	assert.ok(!asked[1]?.includes('Q99999999999'));
	assert.deepEqual(
		found.map((item) => item.id),
		['Q486598', 'Q2283'],
	);
});

test('items come back in the order asked for', async () => {
	const { http } = scripted([fixture('items.json')]);
	const found = await items(http, ['Q2283', 'Q486598']);
	assert.deepEqual(
		found.map((item) => item.id),
		['Q2283', 'Q486598'],
	);
});

test('an error that names no id in the batch throws with its info', async () => {
	const unnamed = '{"error":{"code":"no-such-entity","info":"Nothing there."}}';
	await assert.rejects(
		items(scripted([unnamed]).http, ['Q1']),
		/Nothing there/,
	);
	const elsewhere =
		'{"error":{"code":"no-such-entity","info":"Not in the batch.","id":"Q9"}}';
	await assert.rejects(
		items(scripted([elsewhere]).http, ['Q1']),
		/Not in the batch/,
	);
	const other = '{"error":{"code":"badvalue","info":"Bad value."}}';
	await assert.rejects(
		items(scripted([other]).http, ['Q1']),
		/badvalue.*Bad value/,
	);
});

test('items are asked for fifty at a time, in order', async () => {
	const { http, asked } = scripted(
		Array.from({ length: 3 }, () => '{"entities":{}}'),
	);
	await items(
		http,
		Array.from({ length: 120 }, (_, i) => `Q${i + 1}`),
	);
	assert.equal(asked.length, 3);
	assert.ok(
		asked[0]?.endsWith(
			`ids=${Array.from({ length: 50 }, (_, i) => `Q${i + 1}`).join('%7C')}`,
		),
	);
	assert.doesNotMatch(asked.join(), /maxlag/);
});

test('rows are read, with ids cut down and unbound variables left out', () => {
	const rows = parseRows(fixture('rows.json'));
	assert.equal(rows.length, 3);
	for (const row of rows) assert.match(row.item ?? '', /^Q\d+$/);
	assert.deepEqual(rows[0], {
		item: 'Q486598',
		itemLabel: 'quicksort',
		links: '58',
	});
	assert.deepEqual(rows[1], {
		item: 'Q60864',
		itemLabel: 'bubble sort',
		links: '56',
	});
	assert.deepEqual(rows[2], {
		item: 'Q117241',
		itemLabel: 'insertion sort',
		links: '47',
	});
	const partial = JSON.stringify({
		results: { bindings: [{ a: { value: 'x' }, b: 3 }] },
	});
	assert.deepEqual(parseRows(partial), [{ a: 'x' }]);
});

test('a query is sent as given, as a form', async () => {
	const { http, posted } = scripted([fixture('rows.json')]);
	const query = 'SELECT ?item WHERE { ?item wdt:P31 wd:Q8366 } # é&';
	const rows = await sparql(http, query);
	assert.equal(rows.length, 3);
	assert.equal(posted[0]?.url, 'https://query.wikidata.org/sparql');
	assert.equal(posted[0]?.contentType, 'application/x-www-form-urlencoded');
	assert.equal(
		posted[0]?.body,
		`format=json&query=${encodeURIComponent(query)}`,
	);
});

test('a search reads id, label and description', async () => {
	const reply = JSON.stringify({
		search: [
			{ id: 'Q486598', label: 'quicksort', description: 'sorting algorithm' },
			{ id: 'Q2' },
			{ label: 'no id' },
		],
	});
	const { http, asked } = scripted([reply]);
	assert.deepEqual(await search(http, 'quick sort'), [
		{ id: 'Q486598', label: 'quicksort', description: 'sorting algorithm' },
		{ id: 'Q2', label: '', description: '' },
	]);
	assert.equal(
		asked[0],
		'https://www.wikidata.org/w/api.php?action=wbsearchentities&format=json&language=en&uselang=en&type=item&limit=5&search=quick%20sort',
	);
});

test('the last twelve complete months', () => {
	assert.deepEqual(window12('2026-12-18'), { from: '2025-12', to: '2026-11' });
	assert.deepEqual(window12('2026-01-01'), { from: '2025-01', to: '2025-12' });
	assert.deepEqual(window12('2026-03-31'), { from: '2025-03', to: '2026-02' });
});

test('a page-view address names human traffic, the whole window and a safe title', () => {
	assert.equal(
		viewsUrl('C++ (programming language)', WINDOW),
		'https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/en.wikipedia/all-access/user/C%2B%2B_(programming_language)/monthly/2025120100/2026113000',
	);
	assert.match(
		viewsUrl('A', { from: '2025-03', to: '2026-02' }),
		/\/2025030100\/2026022800$/,
	);
});

test('the last day of the last month is right in a leap year and in December', () => {
	assert.match(
		viewsUrl('A', { from: '2027-03', to: '2028-02' }),
		/\/2028022900$/,
	);
	assert.match(
		viewsUrl('A', { from: '2026-01', to: '2026-12' }),
		/\/2026123100$/,
	);
});

test('a year of views is twelve times the median month', () => {
	assert.equal(yearly(fixture('views.json'), WINDOW), 189480);
	assert.equal(yearly('{"items":[]}', WINDOW), 0);
	const two = JSON.stringify({
		items: [
			{ timestamp: '2025120100', views: 1000 },
			{ timestamp: '2026110100', views: 1000 },
			{ timestamp: '2020010100', views: 99999 },
		],
	});
	assert.equal(yearly(two, WINDOW), 0);
});

test('views is null for a page that is not there', async () => {
	assert.equal(await views(scripted([null]).http, 'Nope', WINDOW), null);
	assert.equal(
		await views(scripted([fixture('views.json')]).http, 'Quicksort', WINDOW),
		189480,
	);
});

test('the recorded tags are read', () => {
	const parsed = parseTags(fixture('tags.json'));
	assert.equal(parsed.counts.get('python'), 2204398);
	assert.equal(parsed.counts.get('quicksort'), 3249);
	assert.equal(parsed.counts.has('no-such-tag-zzz'), false);
	assert.equal(parsed.quota, 296);
	assert.equal(parsed.backoff, 0);
});

test('the address for tags', () => {
	assert.equal(
		tagsUrl(['c#', 'python']),
		'https://api.stackexchange.com/2.3/tags/c%23;python/info?site=stackoverflow&pagesize=100',
	);
});

test('tags are lower-cased and asked once each', async () => {
	const { http, asked } = scripted([fixture('tags.json')]);
	const counts = await tagCounts(
		http,
		['Python', 'python', 'quicksort'],
		async () => {},
	);
	assert.equal(asked.length, 1);
	assert.ok(asked[0]?.includes('/python;quicksort/'));
	assert.equal(counts.get('python'), 2204398);
});

test('tags are asked for fifty at a time, waiting when told to, and stop before the quota runs out', async () => {
	const slept: number[] = [];
	const { http } = scripted([
		sent(
			'{"items":[{"name":"a","count":5}],"quota_remaining":200,"backoff":7}',
		),
		sent('{"items":[],"quota_remaining":4}'),
		sent('{"items":[]}'),
	]);
	const names = Array.from({ length: 120 }, (_, i) => `t${i}`);
	await assert.rejects(
		tagCounts(http, names, async (ms) => {
			slept.push(ms);
		}),
		/Stack Exchange quota is nearly used up/,
	);
	assert.deepEqual(slept, [7000]);
});

const FIFTY_ONE = Array.from(
	{ length: 51 },
	(_, i) => `t${String(i).padStart(2, '0')}`,
);
const LOW =
	'{"items":[{"name":"t00","count":1}],"quota_remaining":4,"backoff":7}';

test('a reply from the cache is read for its counts alone', async () => {
	const slept: number[] = [];
	const { http, asked } = scripted([
		LOW,
		'{"items":[{"name":"t50","count":2}]}',
	]);
	const counts = await tagCounts(http, FIFTY_ONE, async (ms) => {
		slept.push(ms);
	});
	assert.deepEqual(slept, []);
	assert.equal(asked.length, 2);
	assert.equal(counts.get('t00'), 1);
	assert.equal(counts.get('t50'), 2);
});

test('the same reply, sent for, sleeps and stops', async () => {
	const slept: number[] = [];
	const { http, asked } = scripted([sent(LOW)]);
	await assert.rejects(
		tagCounts(http, FIFTY_ONE, async (ms) => {
			slept.push(ms);
		}),
		/Stack Exchange quota is nearly used up/,
	);
	assert.equal(asked.length, 1);
	assert.deepEqual(slept, []);
	const backoff = scripted([
		sent('{"items":[],"quota_remaining":200,"backoff":7}'),
		sent('{"items":[]}'),
	]);
	const waited: number[] = [];
	await tagCounts(backoff.http, FIFTY_ONE, async (ms) => {
		waited.push(ms);
	});
	assert.deepEqual(waited, [7000]);
});

test('the same names always make the same address', async () => {
	const { http, asked } = scripted([fixture('tags.json')]);
	await tagCounts(http, ['b', 'A', 'a', 'c'], async () => {});
	assert.equal(asked.length, 1);
	assert.ok(asked[0]?.includes('/a;b;c/'));
});

test('addresses for symbols are encoded', () => {
	assert.equal(
		tagsUrl(['c++', 'c#', '.net']),
		'https://api.stackexchange.com/2.3/tags/c%2B%2B;c%23;.net/info?site=stackoverflow&pagesize=100',
	);
});

test('a low quota on the last batch is not an error', async () => {
	const http = scripted([sent('{"items":[],"quota_remaining":2}')]).http;
	assert.equal((await tagCounts(http, ['a'], async () => {})).size, 0);
});

test('a summary reads title, extract and item', async () => {
	const { http, asked } = scripted([fixture('summary.json')]);
	const found = await summary(http, 'Quick sort');
	assert.equal(found?.title, 'Quicksort');
	assert.equal(found?.item, 'Q486598');
	assert.match(found?.extract ?? '', /pivot/);
	assert.equal(
		asked[0],
		'https://en.wikipedia.org/api/rest_v1/page/summary/Quick_sort',
	);
	assert.equal(await summary(scripted([null]).http, 'Nope'), null);
	const bare = await summary(
		scripted(['{"title":"T","extract":"E"}']).http,
		'T',
	);
	assert.deepEqual(bare, { title: 'T', extract: 'E', item: null });
});

test('a category is followed to its end, pages and subcategories together', async () => {
	const replies = [
		'{"continue":{"cmcontinue":"x","continue":"-||"},"query":{"categorymembers":[{"ns":0,"title":"A"},{"ns":14,"title":"Category:S1"}]}}',
		'{"query":{"categorymembers":[{"ns":14,"title":"Category:S2"},{"ns":0,"title":"B"}]}}',
	];
	const { http, asked } = scripted(replies);
	assert.deepEqual(await categoryMembers(http, 'Sorting algorithms'), {
		pages: ['A', 'B'],
		subcategories: ['S1', 'S2'],
	});
	assert.equal(asked.length, 2);
	assert.ok(asked[0]?.includes('cmtitle=Category%3ASorting%20algorithms'));
	assert.ok(asked[0]?.includes('cmnamespace=0%7C14&'));
	assert.ok(asked[0]?.includes('cmlimit=500'));
	assert.ok(asked[1]?.includes('cmcontinue=x'));
	assert.ok(asked[1]?.includes('continue=-%7C%7C'));
});

test('a category with nothing in it has two empty lists', async () => {
	const { http } = scripted([fixture('category-empty.json')]);
	assert.deepEqual(await categoryMembers(http, 'Nope'), {
		pages: [],
		subcategories: [],
	});
});

test('links are followed to their end', async () => {
	const replies = [
		'{"continue":{"plcontinue":"y"},"query":{"pages":[{"title":"Q","links":[{"title":"A"}]}]}}',
		'{"query":{"pages":[{"title":"Q","links":[{"title":"B"}]}]}}',
	];
	const { http, asked } = scripted(replies);
	assert.deepEqual(await pageLinks(http, 'Quicksort'), ['A', 'B']);
	assert.ok(asked[0]?.includes('pllimit=500'));
	assert.ok(asked[0]?.includes('redirects=1'));
	assert.ok(asked[0]?.includes('plnamespace=0'));
	assert.ok(asked[1]?.includes('plcontinue=y'));
});

test('the address for an article text asks for extracts and the item, once', () => {
	assert.equal(
		articleUrl('Stooge sort'),
		'https://en.wikipedia.org/w/api.php?action=query&format=json&formatversion=2&prop=extracts%7Cpageprops&ppprop=wikibase_item&explaintext=1&exsectionformat=wiki&redirects=1&titles=Stooge%20sort',
	);
});

test('an article is read whole, with its own title and item', async () => {
	const { http, asked } = scripted([fixture('article-found.json')]);
	const found = await articleText(http, 'Stooge sort');
	assert.equal(asked.length, 1);
	assert.equal(asked[0], articleUrl('Stooge sort'));
	assert.equal(found?.title, 'Stooge sort');
	assert.equal(found?.item, 'Q1754846');
	assert.ok(
		found?.text.startsWith('Stooge sort is a recursive sorting algorithm'),
	);
	assert.ok(found?.text.includes('\n== Implementation ==\n'));
});

test('an article that is missing, or not answered, is null', async () => {
	assert.equal(
		await articleText(scripted([fixture('article-missing.json')]).http, 'Z'),
		null,
	);
	assert.equal(await articleText(scripted([null]).http, 'Z'), null);
	assert.equal(
		await articleText(
			scripted(['{"query":{"pages":[{"title":"T","extract":5}]}}']).http,
			'T',
		),
		null,
	);
	assert.equal(await articleText(scripted(['not json']).http, 'T'), null);
});

test('a redirect gives the article under its own title', async () => {
	const { http } = scripted([fixture('article-redirect.json')]);
	const found = await articleText(http, 'Monkey sort');
	assert.equal(found?.title, 'Bogosort');
	assert.equal(found?.item, 'Q762850');
});

test('an article with no item has none', async () => {
	const { http } = scripted([
		'{"query":{"pages":[{"title":"T","extract":"E"}]}}',
	]);
	assert.deepEqual(await articleText(http, 'T'), {
		title: 'T',
		text: 'E',
		item: null,
	});
});
