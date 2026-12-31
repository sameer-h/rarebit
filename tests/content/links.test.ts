import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { levels, signals } from '../../tools/content/commands.ts';
import { linkCount, linksUrl } from '../../tools/content/linkshere.ts';
import { membersOf } from '../../tools/content/pack.ts';
import { viewsUrl, window12 } from '../../tools/content/pageviews.ts';
import { checkTree } from '../../tools/content/rules.ts';
import { shapeTree } from '../../tools/content/shape.ts';
import { tagsUrl } from '../../tools/content/stackexchange.ts';
import { readFiles } from '../../tools/content/tree.ts';
import { itemsUrl } from '../../tools/content/wikidata.ts';
import { inFolder, read } from './disk.ts';
import { answering } from './fake-http.ts';
import {
	edit,
	readyFiles,
	readyTree,
	sampleExtras,
	sampleFiles,
} from './sample.ts';

const HARD = 'prompts/hard/h-sorting-algorithm.json';
const STANDARD = 'prompts/standard/s-sorting-algorithm.json';
const PROMPT = 'h-sorting-algorithm';
const TODAY = '2026-12-18';
const NO_SLEEP = async () => {};

const without = (files: Record<string, string>, ...names: string[]) =>
	Object.fromEntries(Object.entries(files).filter(([n]) => !names.includes(n)));

function shape(files: Record<string, string>) {
	const { raw, problems } = readFiles(files);
	assert.deepEqual(problems, []);
	return shapeTree(raw);
}

const pageOf = (count: number, first: number, next?: string): string =>
	JSON.stringify({
		...(next === undefined ? {} : { continue: { lhcontinue: next } }),
		query: {
			pages: [
				{
					pageid: 1,
					linkshere: Array.from({ length: count }, (_, i) => ({
						pageid: first + i,
					})),
				},
			],
		},
	});

const missing = JSON.stringify({
	query: { pages: [{ title: 'Nonesuch', missing: true }] },
});

test('a signals file written before links existed loads and reads null for every entity', () => {
	const { tree, problems } = shape({ ...sampleFiles(), ...sampleExtras() });
	assert.deepEqual(problems, []);
	assert.deepEqual(tree.signals[0]?.entities.quicksort, {
		views: 10,
		langs: 3,
		so: null,
		links: null,
	});
});

test('a signals file keeps a count of links, and refuses text in its place', () => {
	const file = 'signals/sorts.json';
	const ok = shape(
		edit({ ...sampleFiles(), ...sampleExtras() }, file, (s) => {
			s.entities.quicksort.links = 40;
		}),
	);
	assert.deepEqual(ok.problems, []);
	assert.equal(ok.tree.signals[0]?.entities.quicksort?.links, 40);
	const bad = shape(
		edit({ ...sampleFiles(), ...sampleExtras() }, file, (s) => {
			s.entities.quicksort.links = 'many';
		}),
	);
	assert.equal(bad.problems[0]?.at, 'entities.quicksort.links');
});

test('a prompt may list links, and not beside so', () => {
	const listing = (...names: string[]) =>
		shape(
			edit(sampleFiles(), HARD, (p) => {
				p.signals = ['panel', 'views', 'langs', ...names];
			}),
		).problems;
	assert.deepEqual(listing('links'), []);
	assert.deepEqual(listing('so', 'links'), [
		{
			file: HARD,
			at: 'signals',
			message:
				"signals lists both so and links; a prompt uses one count from its subject's own community",
		},
	]);
});

test('a standard prompt may not list links', () => {
	const { problems } = shape(
		edit(readyFiles({ round: 'standard' }), STANDARD, (p) => {
			p.signals = ['panel', 'views', 'langs', 'links'];
		}),
	);
	assert.deepEqual(problems, [
		{
			file: STANDARD,
			at: 'signals[3]',
			message: 'links has no weight in the standard round',
		},
	]);
});

function tiedFiles(linkCounts: number[] | null): {
	files: Record<string, string>;
	ids: string[];
} {
	const ids = membersOf(readyTree(), readyTree().prompts[0] as never)
		.map((m) => m.id)
		.slice(-3);
	const [first] = ids;
	assert.ok(first);
	const files = edit(
		edit(
			edit(without(readyFiles(), `rarity/${PROMPT}.json`), HARD, (p) => {
				p.signals = ['panel', 'views', 'langs', 'links'];
			}),
			'signals/sorts.json',
			(signalsFile) => {
				ids.forEach((id, i) => {
					signalsFile.entities[id] = {
						...signalsFile.entities[first],
						links: linkCounts === null ? null : (linkCounts[i] ?? 0),
					};
				});
			},
		),
		`panel/${PROMPT}.json`,
		(panel) => {
			for (const run of panel.runs)
				for (const id of ids) run.familiarity[id] = run.familiarity[first];
		},
	);
	return { files, ids };
}

test('levels with no links for answers the panel rates alike prints them as tied', async () => {
	const { files, ids } = tiedFiles(null);
	await inFolder(files, (dir) => {
		const out = levels(dir, PROMPT);
		assert.equal(out.ok, true, out.lines.join(' | '));
		assert.ok(out.lines.some((l) => l.endsWith(`: ${ids.join(', ')}`)));
	});
});

test('levels orders answers the panel rates alike by their links, and no longer calls them tied', async () => {
	const { files, ids } = tiedFiles([10, 30, 20]);
	await inFolder(files, (dir) => {
		const out = levels(dir, PROMPT);
		assert.equal(out.ok, true, out.lines.join(' | '));
		assert.deepEqual(
			out.lines.filter((l) => l.startsWith('tied on level')),
			[],
		);
		const rows = JSON.parse(read(dir, `rarity/${PROMPT}.json`) ?? '')
			.answers as { id: string }[];
		const at = (id: string) => rows.findIndex((r) => r.id === id);
		const [low, high, mid] = ids;
		assert.ok(low && high && mid);
		assert.ok(at(high) < at(mid) && at(mid) < at(low));
	});
});

function esolangSet(files: Record<string, string>, pages: string[], spare = 0) {
	return edit(without(files, 'signals/sorts.json'), 'sets/sorts.json', (s) => {
		s.entities = s.entities.slice(0, pages.length + 1 + spare);
		pages.forEach((page, i) => {
			s.entities[i + 1].lookup = { esolang: page };
		});
	});
}

const fixture = (name: string): string =>
	readFileSync(`tests/fixtures/content/api/${name}`, 'utf8');
const summaryUrl =
	'https://en.wikipedia.org/api/rest_v1/page/summary/Quicksort';

function wikis(url: string): string | null {
	if (url === itemsUrl(['Q486598'])) return fixture('items.json');
	if (url === summaryUrl) return fixture('summary.json');
	if (url === viewsUrl('Quicksort', window12(TODAY)))
		return fixture('views.json');
	if (url === tagsUrl(['quicksort'])) return fixture('tags.json');
	if (url === linksUrl('Brainfuck')) return pageOf(500, 1, '0|501');
	if (url === linksUrl('Brainfuck', '0|501')) return pageOf(120, 501);
	if (url === linksUrl('Deadfish')) return pageOf(0, 0);
	if (url === linksUrl('Nonesuch')) return missing;
	return null;
}

test('signals counts links for entities with an Esolang page and null for the rest', async () => {
	const files = esolangSet(readyFiles(), ['Brainfuck', 'Deadfish']);
	await inFolder(files, async (dir) => {
		const { http, asked } = answering(wikis);
		const out = await signals(dir, 'sorts', http, TODAY, NO_SLEEP);
		assert.equal(out.ok, true, out.lines.join(' | '));
		assert.ok(out.lines.includes('links for 2 of 3'), out.lines.join(' | '));
		assert.ok(out.lines.some((l) => /^no links: /.test(l)));
		assert.equal(asked.filter((u) => u.includes('esolangs.org')).length, 3);
		const file = JSON.parse(read(dir, 'signals/sorts.json') ?? '');
		assert.equal(file.entities['sort-b'].links, 620);
		assert.equal(file.entities['sort-c'].links, 0);
		assert.equal(file.entities.quicksort.links, null);
	});
});

test('signals prints no links line when no entity has an Esolang page', async () => {
	await inFolder(without(readyFiles(), 'signals/sorts.json'), async (dir) => {
		const { http } = answering(wikis);
		const out = await signals(dir, 'sorts', http, TODAY, NO_SLEEP);
		assert.ok(!out.lines.some((l) => l.includes('links')));
		const file = JSON.parse(read(dir, 'signals/sorts.json') ?? '');
		assert.equal(file.entities.quicksort.links, null);
	});
});

test('signals stops and writes nothing when an Esolang page does not exist', async () => {
	const files = esolangSet(readyFiles(), ['Brainfuck', 'Nonesuch']);
	await inFolder(files, async (dir) => {
		const { http } = answering(wikis);
		const out = await signals(dir, 'sorts', http, TODAY, NO_SLEEP);
		assert.deepEqual(out, {
			lines: ['sort-c: lookup.esolang "Nonesuch" has no page'],
			ok: false,
		});
		assert.equal(read(dir, 'signals/sorts.json'), null);
	});
});

test('an entity with views, editions, a tag or links is not listed as having no signal at all', async () => {
	const files = esolangSet(readyFiles(), ['Brainfuck'], 1);
	await inFolder(files, async (dir) => {
		const { http } = answering(wikis);
		const out = await signals(dir, 'sorts', http, TODAY, NO_SLEEP);
		const none = out.lines.find((l) => l.startsWith('no signal at all')) ?? '';
		assert.ok(!none.includes('sort-b'), none);
		assert.ok(none.includes('sort-c'), none);
	});
});

const NO_COUNTS =
	'signals lists links, but the signals file holds no count of links: run signals again';

function linksProblems(count: number | null): string[] {
	const files = edit(
		edit({ ...sampleFiles(), ...sampleExtras() }, HARD, (p) => {
			p.signals = ['panel', 'views', 'langs', 'links'];
		}),
		'signals/sorts.json',
		(s) => {
			s.entities.quicksort.links = count;
		},
	);
	return checkTree(shape(files).tree)
		.filter((p) => p.file === HARD && /links/.test(p.message))
		.map((p) => p.message);
}

test('a prompt that lists links over a signals file with no count of links is told to run signals again', () => {
	assert.deepEqual(linksProblems(null), [NO_COUNTS]);
});

test('a prompt that lists links is not told so once one entity has a count', () => {
	assert.deepEqual(linksProblems(0), []);
	assert.deepEqual(linksProblems(12), []);
});

test('a prompt that lists so over a signals file with no counts of links is not told so', () => {
	const { tree } = shape({ ...sampleFiles(), ...sampleExtras() });
	assert.deepEqual(
		checkTree(tree).filter((p) => /links/.test(p.message)),
		[],
	);
});

const redirected = (target: string): string =>
	JSON.stringify({
		query: {
			redirects: [{ from: 'Bf', to: target }],
			pages: [
				{ pageid: 3, title: target, linkshere: [{ pageid: 1 }, { pageid: 2 }] },
			],
		},
	});

test('the links url asks the wiki to follow a redirect', () => {
	assert.match(linksUrl('Bf'), /&redirects=1&titles=Bf$/);
});

test('a title that is a redirect gives the count of the page it resolves to', async () => {
	const { http } = answering((url) =>
		url === linksUrl('Bf') ? redirected('Brainfuck') : null,
	);
	assert.equal(await linkCount(http, 'Bf'), 2);
});

test('a title that is not a redirect is counted as before', async () => {
	const { http } = answering((url) =>
		url === linksUrl('Brainfuck', '0|2')
			? pageOf(3, 3)
			: url === linksUrl('Brainfuck')
				? pageOf(2, 1, '0|2')
				: null,
	);
	assert.equal(await linkCount(http, 'Brainfuck'), 5);
});
