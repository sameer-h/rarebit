import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { test } from 'node:test';
import {
	checkArgs,
	checkCommand,
	fetchCommand,
	fetchUsage,
	fmt,
	isFetchCommand,
	judge,
	judgePinned,
	levels,
	levelsList,
	levelsTry,
	mark,
	panelAdd,
	panelBriefOf,
	panelDrop,
	panelTopUp,
	review,
	sharedRun,
	signals,
	sim,
	simAdd,
	simArgs,
	simBriefOf,
	simCounts,
} from '../../tools/content/commands.ts';
import { createHttp, type HttpPorts } from '../../tools/content/http.ts';
import { field } from '../../tools/content/json.ts';
import {
	crowdCounts,
	fingerprint,
	membersOf,
	packPrompt,
	ratingOf,
} from '../../tools/content/pack.ts';
import { textFromPage } from '../../tools/content/pagetext.ts';
import { viewsUrl, window12 } from '../../tools/content/pageviews.ts';
import { panelBrief, runSeed, topUpBrief } from '../../tools/content/panel.ts';
import { pinnedResults } from '../../tools/content/pinned.ts';
import { checkContent } from '../../tools/content/rules.ts';
import { loadTree, shapeTree } from '../../tools/content/shape.ts';
import { simBrief } from '../../tools/content/simbrief.ts';
import { tagsUrl } from '../../tools/content/stackexchange.ts';
import { infoboxOf, listsOf, tablesOf } from '../../tools/content/tables.ts';
import { readFiles, showProblem, standard } from '../../tools/content/tree.ts';
import type { Prompt } from '../../tools/content/types.ts';
import { itemsUrl } from '../../tools/content/wikidata.ts';
import {
	articleText,
	articleUrl,
	categoryMembers,
	tablesUrl,
} from '../../tools/content/wikipedia.ts';
import { everything, inFolder, read } from './disk.ts';
import { answering } from './fake-http.ts';
import {
	edit,
	readyFiles,
	readyTree,
	SHOWN_LABEL,
	SHOWN_LINE,
	sampleEntity,
	sampleFiles,
	sharedFiles,
} from './sample.ts';

const TODAY = '2026-12-18';
const PROMPT = 'h-sorting-algorithm';
const LEVELS_MISSING =
	'levels are missing or out of date: judged with level 1 for every answer (verdicts do not depend on levels)';
const NO_SLEEP = async () => {};
const fixture = (name: string): string =>
	readFileSync(`tests/fixtures/content/api/${name}`, 'utf8');
const summaryUrl = (title: string): string =>
	`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.replaceAll(' ', '_'))}`;

function without(
	files: Record<string, string>,
	...names: string[]
): Record<string, string> {
	return Object.fromEntries(
		Object.entries(files).filter(([name]) => !names.includes(name)),
	);
}

function sources(url: string): string | null {
	if (url === itemsUrl(['Q486598'])) return fixture('items.json');
	if (url === summaryUrl('Quicksort')) return fixture('summary.json');
	if (url === viewsUrl('Quicksort', window12(TODAY)))
		return fixture('views.json');
	if (url === tagsUrl(['quicksort'])) return fixture('tags.json');
	return null;
}

function reply(ids: string[], over: Record<string, unknown> = {}): string {
	const first = ids[0] ?? '';
	const second = ids[1] ?? '';
	return `Here it is:\n${JSON.stringify({
		crowd: { [first]: 60, [second]: 30, other: 10 },
		familiarity: Object.fromEntries(ids.map((id) => [id, 2])),
		picks: [],
		...over,
	})}\nThat is all.`;
}

const draft = () =>
	without(readyFiles(), `panel/${PROMPT}.json`, `rarity/${PROMPT}.json`);

function firstOf<T>(list: T[]): T {
	const [first] = list;
	assert.ok(first !== undefined);
	return first;
}

const memberIds = () => {
	const tree = readyTree();
	return membersOf(tree, firstOf(tree.prompts)).map((m) => m.id);
};

test('fmt puts a loose file into the standard layout and leaves the rest alone', async () => {
	const files = readyFiles();
	const loose = JSON.stringify(JSON.parse(files['sets/sorts.json'] ?? ''));
	await inFolder({ ...files, 'sets/sorts.json': loose }, (dir) => {
		const first = fmt(dir);
		assert.deepEqual(first, { lines: ['rewrote sets/sorts.json'], ok: true });
		assert.equal(read(dir, 'sets/sorts.json'), files['sets/sorts.json']);
		assert.equal(read(dir, 'sources.json'), files['sources.json']);
		assert.deepEqual(fmt(dir), { lines: ['nothing to rewrite'], ok: true });
		assert.deepEqual(everything(dir), Object.keys(files).sort());
	});
});

test('fmt names a file that is not JSON, fails, and still rewrites the others', async () => {
	const files = readyFiles();
	const loose = JSON.stringify(JSON.parse(files['sets/sorts.json'] ?? ''));
	await inFolder(
		{ ...files, 'sets/sorts.json': loose, 'sim/broken.json': '{ nope' },
		(dir) => {
			const out = fmt(dir);
			assert.equal(out.ok, false);
			assert.deepEqual(out.lines.sort(), [
				'rewrote sets/sorts.json',
				'sim/broken.json: not JSON',
			]);
			assert.equal(read(dir, 'sets/sorts.json'), files['sets/sorts.json']);
			assert.equal(read(dir, 'sim/broken.json'), '{ nope');
		},
	);
});

test('signals fetches each number once and writes the whole file', async () => {
	await inFolder(without(readyFiles(), 'signals/sorts.json'), async (dir) => {
		const { http, asked } = answering(sources);
		const out = await signals(dir, 'sorts', http, TODAY, NO_SLEEP);
		assert.equal(out.ok, true);
		assert.deepEqual(out.lines.slice(0, 3), [
			'langs for 1 of 40',
			'views for 1 of 40',
			'so for 1 of 40',
		]);
		assert.deepEqual(out.lines.slice(3, 6), [
			'no langs for 39 entities',
			'no views for 39 entities',
			'no so for 39 entities',
		]);
		const none = out.lines[6] ?? '';
		assert.match(none, /^no signal at all: sort-b, /);
		assert.ok(!none.includes('quicksort'));
		assert.equal(none.split(', ').length, 39);
		assert.equal(new Set(asked).size, asked.length);
		const text = read(dir, 'signals/sorts.json') ?? '';
		const file = JSON.parse(text);
		assert.equal(text, standard(file));
		assert.deepEqual(file.window, { from: '2025-12', to: '2026-11' });
		assert.equal(file.fetched, TODAY);
		assert.equal(file.set, 'sorts');
		assert.deepEqual(file.entities.quicksort, {
			views: 189480,
			langs: 50,
			so: 3249,
			links: null,
		});
		assert.deepEqual(file.entities['sort-b'], {
			views: null,
			langs: null,
			so: null,
			links: null,
		});
		assert.equal(Object.keys(file.entities).length, 40);
	});
});

test('signals leaves no file behind when a source fails', async () => {
	await inFolder(without(draft(), 'signals/sorts.json'), async (dir) => {
		let calls = 0;
		const { http } = answering((url) => {
			calls += 1;
			if (calls === 2) return new Error('connection dropped');
			return sources(url);
		});
		await assert.rejects(
			signals(dir, 'sorts', http, TODAY, NO_SLEEP),
			/connection dropped/,
		);
		assert.deepEqual(
			everything(dir).filter((f) => f.startsWith('signals')),
			[],
		);
		assert.ok(!everything(dir).some((f) => f.includes('.tmp')));
	});
});

test('signals refuses a merged item and a title that leads elsewhere, naming every one', async () => {
	let files = readyFiles();
	files = edit(files, 'sets/sorts.json', (s) => {
		const [a, b, c] = [s.entities[1], s.entities[2], s.entities[3]];
		a.wikidata = 'Q17000000';
		b.lookup.wiki = 'Quick_sort';
		c.lookup.wiki = 'Nonesuch';
	});
	await inFolder(without(files, 'signals/sorts.json'), async (dir) => {
		const { http } = answering((url) => {
			if (url === itemsUrl(['Q486598', 'Q17000000']))
				return fixture('items-redirect.json');
			if (url === summaryUrl('Quick sort')) return fixture('summary.json');
			return sources(url);
		});
		const out = await signals(dir, 'sorts', http, TODAY, NO_SLEEP);
		assert.equal(out.ok, false);
		assert.deepEqual(out.lines, [
			'sort-b: item Q17000000 has been merged into Q15580155; use the new id',
			'sort-c: lookup.wiki "Quick_sort" is not the article\'s own title; use "Quicksort"',
			'sort-d: lookup.wiki "Nonesuch" has no article',
		]);
		assert.equal(read(dir, 'signals/sorts.json'), null);
	});
});

test('signals says so when the set is missing and writes nothing', async () => {
	await inFolder(readyFiles(), async (dir) => {
		const { http, asked } = answering(sources);
		const out = await signals(dir, 'nonesuch', http, TODAY, NO_SLEEP);
		assert.deepEqual(out, { lines: ['no such set: nonesuch'], ok: false });
		assert.deepEqual(asked, []);
	});
});

test('levels writes what the rules expect, and prints the table, the flags and the egg candidates', async () => {
	const files = without(readyFiles(), `rarity/${PROMPT}.json`);
	await inFolder(files, (dir) => {
		assert.ok(
			checkContent(dir).some((p) => /out of date|levels/.test(p.message)),
		);
		const out = levels(dir, PROMPT);
		assert.equal(out.ok, true);
		const rows = out.lines.filter((l) => l.startsWith('level '));
		assert.equal(rows.length, 7);
		assert.match(
			rows[0] ?? '',
			/^level 1: \d+ answers, \d+% of players \(target 50%\)$/,
		);
		assert.match(
			rows[6] ?? '',
			/^level 7: \d+ answers, \d+% of players \(target 2%\)$/,
		);
		const total = rows.reduce(
			(sum, r) => sum + Number(/: (\d+) answers/.exec(r)?.[1]),
			0,
		);
		assert.equal(total, 40);
		const eggs =
			out.lines.find((l) => l.startsWith('egg candidates, rarest first: ')) ??
			'';
		assert.match(
			eggs,
			/^egg candidates, rarest first: Sort \w+ \(level [567], \d+ editions, panel \d\.\d\)(, Sort \w+ \(level [567], \d+ editions, panel \d\.\d\))*$/,
		);
		const file = JSON.parse(read(dir, `rarity/${PROMPT}.json`) ?? '');
		assert.equal(file.prompt, PROMPT);
		assert.equal(file.revision, 1);
		assert.equal(file.answers.length, 40);
		assert.equal(
			read(dir, `rarity/${PROMPT}.json`),
			readyFiles()[`rarity/${PROMPT}.json`],
		);
		assert.ok(
			!checkContent(dir).some((p) => p.message.includes('out of date')),
		);
		for (const line of out.lines.filter((l) => l.startsWith('pick? '))) {
			assert.match(line, /^pick\? [\w-]+(, [\w-]+)*$/);
		}
	});
});

test('levels writes nothing when a piece is missing', async () => {
	await inFolder(draft(), (dir) => {
		const out = levels(dir, PROMPT);
		assert.equal(out.ok, false);
		assert.ok(out.lines.some((l) => /no panel file/.test(l)));
		assert.equal(read(dir, `rarity/${PROMPT}.json`), null);
		assert.deepEqual(levels(dir, 'nonesuch'), {
			lines: ['no such prompt: nonesuch'],
			ok: false,
		});
	});
});

test('a panel brief is printed for one run, and a good reply is added under its run number', async () => {
	const ids = memberIds();
	await inFolder(draft(), (dir) => {
		const tree = readyTree();
		const prompt = firstOf(tree.prompts);
		const brief = panelBriefOf(dir, PROMPT, 2);
		assert.equal(brief.ok, true);
		assert.equal(
			brief.lines.join('\n'),
			panelBrief(prompt, membersOf(tree, prompt), 2),
		);
		assert.equal(panelBriefOf(dir, PROMPT, 9).ok, false);

		const added = panelAdd(dir, PROMPT, 3, reply(ids));
		assert.equal(added.ok, true);
		const first = JSON.parse(read(dir, `panel/${PROMPT}.json`) ?? '');
		assert.equal(first.prompt, PROMPT);
		assert.equal(first.revision, 1);
		assert.equal(first.runs.length, 1);
		assert.deepEqual(first.runs[0], {
			run: 3,
			seed: runSeed(PROMPT, 1, 3),
			crowd: { [ids[0] ?? '']: 60, [ids[1] ?? '']: 30, other: 10 },
			familiarity: Object.fromEntries(ids.map((id) => [id, 2])),
			picks: [],
		});

		assert.equal(
			panelAdd(dir, PROMPT, 1, reply(ids, { picks: [ids[4] ?? ''] })).ok,
			true,
		);
		assert.equal(
			panelAdd(dir, PROMPT, 3, reply(ids, { picks: [ids[5] ?? ''] })).ok,
			true,
		);
		const second = JSON.parse(read(dir, `panel/${PROMPT}.json`) ?? '');
		assert.deepEqual(
			second.runs.map((r: { run: number }) => r.run),
			[1, 3],
		);
		assert.deepEqual(second.runs[1].picks, [ids[5]]);
		const text = read(dir, `panel/${PROMPT}.json`) ?? '';
		assert.equal(text, standard(JSON.parse(text)));
	});
});

test('a reply equal to another run of the same prompt is refused and the file is unchanged', async () => {
	const ids = memberIds();
	await inFolder(draft(), (dir) => {
		assert.equal(panelAdd(dir, PROMPT, 1, reply(ids)).ok, true);
		const before = read(dir, `panel/${PROMPT}.json`);
		assert.deepEqual(panelAdd(dir, PROMPT, 2, reply(ids)), {
			lines: [
				'run 2 is the same as run 1: each panel member answers for itself',
			],
			ok: false,
		});
		assert.equal(read(dir, `panel/${PROMPT}.json`), before);
		assert.equal(panelAdd(dir, PROMPT, 1, reply(ids)).ok, true);
		assert.equal(
			panelAdd(dir, PROMPT, 2, reply(ids, { picks: [ids[3] ?? ''] })).ok,
			true,
		);
	});
});

test('a reply with the same picks in another order is the same run', async () => {
	const ids = memberIds();
	const [a = '', b = ''] = ids;
	await inFolder(draft(), (dir) => {
		assert.equal(
			panelAdd(dir, PROMPT, 1, reply(ids, { picks: [a, b] })).ok,
			true,
		);
		assert.deepEqual(panelAdd(dir, PROMPT, 2, reply(ids, { picks: [b, a] })), {
			lines: [
				'run 2 is the same as run 1: each panel member answers for itself',
			],
			ok: false,
		});
	});
});

test('a panel file for another revision is replaced by one holding only the new run', async () => {
	const files = edit(readyFiles(), `panel/${PROMPT}.json`, (p) => {
		p.revision = 2;
	});
	await inFolder(files, (dir) => {
		const out = panelAdd(dir, PROMPT, 2, reply(memberIds()));
		assert.equal(out.ok, true);
		const file = JSON.parse(read(dir, `panel/${PROMPT}.json`) ?? '');
		assert.equal(file.revision, 1);
		assert.deepEqual(
			file.runs.map((r: { run: number }) => r.run),
			[2],
		);
	});
});

test('a reply that misses an answer is refused and the file is unchanged', async () => {
	const ids = memberIds();
	await inFolder(readyFiles(), (dir) => {
		const before = read(dir, `panel/${PROMPT}.json`);
		const missing = Object.fromEntries(ids.slice(1).map((id) => [id, 2]));
		const out = panelAdd(dir, PROMPT, 3, reply(ids, { familiarity: missing }));
		assert.equal(out.ok, false);
		assert.deepEqual(out.lines, [`run 3: ${ids[0]} is not rated`]);
		assert.equal(read(dir, `panel/${PROMPT}.json`), before);

		const short = panelAdd(
			dir,
			PROMPT,
			3,
			reply(ids, { crowd: { other: 90 } }),
		);
		assert.deepEqual(short.lines, [
			`panel/${PROMPT}.json: runs[2].crowd: must add up to 100`,
		]);

		const wild = Object.fromEntries(ids.map((id) => [id, 7]));
		const shape = panelAdd(dir, PROMPT, 3, reply(ids, { familiarity: wild }));
		assert.equal(shape.ok, false);
		assert.ok(shape.lines.every((l) => l.startsWith(`panel/${PROMPT}.json: `)));
		assert.ok(shape.lines.length > 0);

		const picks = panelAdd(
			dir,
			PROMPT,
			3,
			reply(ids, { picks: ids.slice(0, 4) }),
		);
		assert.equal(picks.ok, false);

		assert.deepEqual(panelAdd(dir, PROMPT, 3, 'I cannot do that.'), {
			lines: ['no reply found'],
			ok: false,
		});
		assert.equal(read(dir, `panel/${PROMPT}.json`), before);
	});
});

test('a panel file that does not shape is not overwritten', async () => {
	await inFolder(
		{ ...readyFiles(), [`panel/${PROMPT}.json`]: standard({ prompt: PROMPT }) },
		(dir) => {
			const before = read(dir, `panel/${PROMPT}.json`);
			const out = panelAdd(dir, PROMPT, 1, reply(memberIds()));
			assert.equal(out.ok, false);
			assert.ok(out.lines.length > 0);
			assert.equal(read(dir, `panel/${PROMPT}.json`), before);
		},
	);
});

test('sim passes the ready sample and fails with the reasons when inputs are rejected', async () => {
	await inFolder(readyFiles(), (dir) => {
		const out = sim(dir, PROMPT);
		assert.deepEqual(out, {
			lines: [
				'accept 300',
				'coverage ok: 300 inputs, 0 rejected and reviewed, 0 of them noise',
			],
			ok: true,
		});
	});
	const inputs = [
		...Array.from({ length: 290 }, (_, i) => sampleEntity((i % 30) + 1).label),
		'zzzz qqqq',
		'zzzz qqqq',
		'xxxx wwww',
		'mmmm nnnn',
	];
	const files = edit(readyFiles(), `sim/${PROMPT}.json`, (s) => {
		s.inputs = inputs;
		s.reviewed = { 'zzzz qqqq': 'a joke nobody would count' };
	});
	await inFolder(files, (dir) => {
		const out = sim(dir, PROMPT);
		assert.equal(out.ok, false);
		assert.deepEqual(out.lines, [
			'accept 290',
			'reject 4',
			'rejected: zzzz qqqq (reviewed: a joke nobody would count)',
			'rejected: xxxx wwww (NOT REVIEWED)',
			'rejected: mmmm nnnn (NOT REVIEWED)',
			'needs at least 300 inputs, has 294',
			'2 rejected inputs are not reviewed',
		]);
	});
	await inFolder(
		edit(readyFiles(), `sim/${PROMPT}.json`, (s) => {
			s.inputs = ['Sort B'];
		}),
		(dir) => {
			const out = sim(dir, PROMPT);
			assert.equal(out.ok, false);
			assert.deepEqual(out.lines, [
				'accept 1',
				'needs at least 300 inputs, has 1',
			]);
		},
	);
});

test('sim runs before levels exist, and says so when there is no sim file or no prompt', async () => {
	const files = without(readyFiles(), `rarity/${PROMPT}.json`);
	await inFolder(files, (dir) => {
		assert.deepEqual(sim(dir, PROMPT), {
			lines: [
				LEVELS_MISSING,
				'accept 300',
				'coverage ok: 300 inputs, 0 rejected and reviewed, 0 of them noise',
			],
			ok: true,
		});
		assert.deepEqual(sim(dir, 'nonesuch'), {
			lines: ['no such prompt: nonesuch'],
			ok: false,
		});
	});
	await inFolder(without(readyFiles(), `sim/${PROMPT}.json`), (dir) => {
		assert.deepEqual(sim(dir, PROMPT), { lines: ['no sim file'], ok: false });
	});
});

test('mark writes the fingerprint and refuses a stranger', async () => {
	const tree = readyTree();
	const set = firstOf(tree.sets);
	const quick = firstOf(set.entities);
	const other = firstOf(set.entities.slice(1));
	await inFolder(without(readyFiles(), 'checked/sorts.json'), (dir) => {
		const stranger = mark(dir, 'sorts', ['quicksort', 'nonesuch'], TODAY);
		assert.deepEqual(stranger, {
			lines: ['nonesuch is not in sorts'],
			ok: false,
		});
		assert.equal(read(dir, 'checked/sorts.json'), null);

		const one = mark(dir, 'sorts', ['quicksort'], TODAY);
		assert.equal(one.ok, true);
		assert.equal(
			read(dir, 'checked/sorts.json'),
			standard({
				set: 'sorts',
				date: TODAY,
				checked: { quicksort: fingerprint(quick) },
			}),
		);
		mark(dir, 'sorts', [other.id], '2026-12-19');
		assert.deepEqual(JSON.parse(read(dir, 'checked/sorts.json') ?? ''), {
			set: 'sorts',
			date: '2026-12-19',
			checked: {
				quicksort: fingerprint(quick),
				[other.id]: fingerprint(other),
			},
		});
		assert.deepEqual(mark(dir, 'nonesuch', ['quicksort'], TODAY), {
			lines: ['no such set: nonesuch'],
			ok: false,
		});
	});
	await inFolder(without(readyFiles(), 'checked/sorts.json'), (dir) => {
		assert.equal(mark(dir, 'sorts', ['--all'], TODAY).ok, true);
		const file = JSON.parse(read(dir, 'checked/sorts.json') ?? '');
		assert.equal(Object.keys(file.checked).length, 40);
		assert.ok(checkContent(dir).every((p) => !/fact check/.test(p.message)));
	});
});

test('a mark cannot be written over a folder, and leaves no temporary file', async () => {
	await inFolder(
		{
			...without(readyFiles(), 'checked/sorts.json'),
			'checked/sorts.json/keep.txt': 'x',
		},
		(dir) => {
			assert.throws(() => mark(dir, 'sorts', ['quicksort'], TODAY));
			assert.ok(!everything(dir).some((f) => f.endsWith('.tmp')));
			assert.equal(read(dir, 'checked/sorts.json/keep.txt'), 'x');
		},
	);
});

test('a copied run of six words is found whatever the case and the commas', () => {
	assert.equal(
		sharedRun(
			'Picks a pivot, splits the list around it',
			'It picks a pivot splits the LIST around it and recurses',
			6,
		),
		'picks a pivot splits the list around it',
	);
	assert.equal(
		sharedRun('Picks a pivot and splits', 'picks a pivot then splits', 6),
		null,
	);
});

function reviewFiles(): Record<string, string> {
	return edit(readyFiles(), 'sets/sorts.json', (s) => {
		s.entities[1].lookup = { wiki: 'Missing page' };
		s.entities[2].wikidata = 'Q1';
		s.entities[2].lookup = { wiki: 'Quicksort' };
		s.entities[3].link = 'https://en.wikipedia.org/wiki/Copy_page';
		s.entities[3].explain.standard =
			'A sentence that says this sentence stands in for the opening paragraph of the article, nearly';
	});
}

const articleReply = (title: string, text: string, item?: string): string =>
	JSON.stringify({
		query: {
			pages: [
				{
					title,
					extract: text,
					...(item === undefined ? {} : { pageprops: { wikibase_item: item } }),
				},
			],
		},
	});
const articleMissing = (title: string): string =>
	JSON.stringify({ query: { pages: [{ title, missing: true }] } });
const STAND_IN =
	'This sentence stands in for the opening paragraph of the article in tests. It says that a pivot is picked and the list is split around it.';

function reviewSources(url: string): string | null {
	if (url === articleUrl('Missing page')) return articleMissing('Missing page');
	if (url === articleUrl('Copy page'))
		return articleReply(
			'Copy page',
			'This sentence stands in for the opening paragraph of the article in tests.',
		);
	if (url === articleUrl('Quicksort'))
		return articleReply('Quicksort', STAND_IN, 'Q486598');
	return sources(url);
}

test('review flags a missing page, another item and a copied line', async () => {
	await inFolder(reviewFiles(), async (dir) => {
		const { http } = answering(reviewSources);
		const out = await review(dir, 'sorts', http);
		assert.equal(out.ok, false);
		const block = (id: string): string[] => {
			const at = out.lines.findIndex((l) => l.startsWith(`${id}: `));
			const rest = out.lines.slice(at + 1);
			const end = rest.findIndex((l) => /^\S/.test(l));
			return rest.slice(0, end < 0 ? rest.length : end);
		};
		assert.ok(out.lines.includes('quicksort: Quicksort'));
		assert.ok(block('quicksort').some((l) => l.includes('Picks a pivot')));
		assert.ok(
			block('quicksort').some((l) =>
				l.includes('This sentence stands in for the opening paragraph'),
			),
		);
		assert.ok(out.lines.includes('sort-b: Sort B'));
		assert.ok(
			block('sort-b').includes(
				'  LINK MISSING: no article titled "Missing page"; correct the link or the lookup',
			),
		);
		assert.ok(
			block('sort-c').includes(
				'  ITEM DIFFERS: Q486598 is not Q1; one of the two is wrong',
			),
		);
		assert.ok(
			block('sort-d').includes(
				'  COPIED (standard): this sentence stands in for the opening paragraph of the article',
			),
		);
		assert.ok(!out.lines.some((l) => l.startsWith('sort-e: ')));
		assert.match(
			out.lines.at(-1) ?? '',
			/^not compared, no article: .*\bsort-e\b/,
		);
		assert.equal(
			out.lines.filter((l) => /LINK MISSING|ITEM DIFFERS|COPIED/.test(l))
				.length,
			3,
		);
	});
});

test("review prints and compares a prompt's own line for an answer", async () => {
	const files = edit(
		readyFiles(),
		'prompts/hard/h-sorting-algorithm.json',
		(p) => {
			p.shown = {
				quicksort: {
					line: 'Says this sentence stands in for the opening paragraph of it',
				},
			};
		},
	);
	await inFolder(files, async (dir) => {
		const { http } = answering(reviewSources);
		const out = await review(dir, 'sorts', http);
		assert.ok(
			out.lines.includes(
				'  h-sorting-algorithm line: Says this sentence stands in for the opening paragraph of it',
			),
			out.lines.join('\n'),
		);
		assert.ok(
			out.lines.includes(
				'  COPIED (h-sorting-algorithm line): this sentence stands in for the opening paragraph of',
			),
			out.lines.join('\n'),
		);
		assert.equal(out.ok, false);
	});
});

test('review compares each line with the whole article, six words in a row and no fewer', async () => {
	const deep = `${STAND_IN}\n== History ==\nThe method was first described by an unnamed clerk in a ledger of small sorting jobs.`;
	const reviewed = async (line: string) => {
		const files = edit(readyFiles(), 'sets/sorts.json', (s) => {
			s.entities[0].explain.hard = line;
		});
		const { http } = answering((url) =>
			url === articleUrl('Quicksort')
				? articleReply('Quicksort', deep, 'Q486598')
				: null,
		);
		return inFolder(files, (dir) => review(dir, 'sorts', http));
	};
	const six = await reviewed(
		'A clerk is said to have used it: first described by an unnamed clerk in a ledger',
	);
	assert.equal(six.ok, false);
	assert.ok(
		six.lines.includes(
			'  COPIED (hard): first described by an unnamed clerk in a ledger',
		),
		six.lines.join('\n'),
	);
	const five = await reviewed(
		'He was named in a note by an unnamed clerk in the office',
	);
	assert.ok(
		!five.lines.some((l) => l.includes('COPIED')),
		five.lines.join('\n'),
	);
});

test('review cuts the extract at 300 characters and passes a clean set', async () => {
	const long = `${'word '.repeat(100)}end`;
	const { http } = answering((url) =>
		url === articleUrl('Quicksort')
			? articleReply('Quicksort', long, 'Q486598')
			: null,
	);
	await inFolder(readyFiles(), async (dir) => {
		const out = await review(dir, 'sorts', http);
		assert.equal(out.ok, true);
		assert.ok(out.lines.includes(`  extract: ${long.slice(0, 300)}`));
		assert.ok(!out.lines.some((l) => l.includes(long.slice(0, 301))));
		assert.deepEqual(await review(dir, 'nonesuch', http), {
			lines: ['no such set: nonesuch'],
			ok: false,
		});
	});
});

test('every command prints its usage on wrong arguments', () => {
	const run = (file: string, args: string[], first: string) => {
		const done = spawnSync(
			process.execPath,
			[`tools/content/${file}.ts`, ...args],
			{
				encoding: 'utf8',
			},
		);
		assert.equal(done.status, 1, file);
		assert.equal(
			(done.stderr.split('\n')[0] ?? '').startsWith(first),
			true,
			file,
		);
	};
	run(
		'check',
		['--only'],
		'usage: node tools/content/check.ts [dir] [--only <name…>]',
	);
	run(
		'check',
		['x', '--only'],
		'usage: node tools/content/check.ts [dir] [--only <name…>]',
	);
	run('signals', [], 'usage: node --use-env-proxy tools/content/signals.ts');
	run('levels', [], 'usage: node tools/content/levels.ts');
	run('panel-run', [], 'usage: node tools/content/panel-run.ts');
	run('panel-run', ['add', 'p', '1'], 'usage: node tools/content/panel-run.ts');
	run('sim', [], 'usage: node tools/content/sim.ts');
	run('mark', [], 'usage: node tools/content/mark.ts');
	run('review', [], 'usage: node --use-env-proxy tools/content/review.ts');
	run('fetch', [], 'usage: node --use-env-proxy tools/content/fetch.ts');
	run(
		'fetch',
		['nonsense'],
		'usage: node --use-env-proxy tools/content/fetch.ts',
	);
});

test('a refused top-up brief goes to stderr with exit 1 and nothing to stdout', async () => {
	const files = Object.fromEntries(
		Object.entries(readyFiles()).map(([k, v]) => [`content/${k}`, v]),
	);
	await inFolder(files, (cwd) => {
		const done = spawnSync(
			process.execPath,
			[
				join(process.cwd(), 'tools/content/panel-run.ts'),
				'brief',
				PROMPT,
				'1',
				'--added',
			],
			{ encoding: 'utf8', cwd },
		);
		assert.equal(done.status, 1, done.stdout + done.stderr);
		assert.equal(done.stdout, '');
		assert.match(done.stderr, /every answer is rated/);
	});
});

test('fetch knows its commands before any client is made', () => {
	for (const name of [
		'search',
		'items',
		'sparql',
		'views',
		'tags',
		'summary',
		'category',
		'links',
		'article',
		'find',
	]) {
		assert.equal(isFetchCommand(name), true, name);
		assert.ok(
			fetchUsage().some((line) => line.startsWith(`${name} `)),
			name,
		);
	}
	for (const name of ['', 'nonsense', 'constructor', 'Search', 'toString']) {
		assert.equal(isFetchCommand(name), false, name);
	}
});

test('the loader still reads a folder the commands wrote', async () => {
	await inFolder(draft(), (dir) => {
		panelAdd(dir, PROMPT, 1, reply(memberIds()));
		const { problems } = loadTree(dir);
		assert.deepEqual(
			problems.filter((p) => p.file.startsWith('panel/')).map(showProblem),
			[],
		);
	});
});

const junk = (n: number): string[] =>
	Array.from(
		{ length: n },
		(_, i) => `${'zq'.repeat(2)}${'xyz'[i % 3]}${i} vwxy`,
	);
const accepted = (n: number): string[] =>
	Array.from({ length: n }, (_, i) => sampleEntity((i % 30) + 1).label);

async function simWith(
	inputs: string[],
	reviewed: Record<string, string>,
	check: (out: { lines: string[]; ok: boolean }) => void,
) {
	const files = edit(readyFiles(), `sim/${PROMPT}.json`, (s) => {
		s.inputs = inputs;
		s.reviewed = reviewed;
	});
	await inFolder(files, (dir) => check(sim(dir, PROMPT)));
}

const allReviewed = (inputs: string[]) =>
	Object.fromEntries(inputs.map((i) => [i, 'a joke nobody would count']));

test('sim gives one sentence for each part of the rule that fails', async () => {
	await simWith(accepted(120), {}, (out) => {
		assert.equal(out.ok, false);
		assert.deepEqual(out.lines.slice(1), [
			'needs at least 300 inputs, has 120',
		]);
	});
	const twelve = junk(12);
	await simWith([...accepted(288), ...twelve], allReviewed(twelve), (out) => {
		assert.equal(out.ok, false);
		assert.equal(
			out.lines[out.lines.length - 1],
			'12 of 300 inputs are rejected attempts at an answer, which is 3% or more',
		);
		assert.ok(!out.lines.some((l) => l.includes('not reviewed')));
	});
	const two = junk(2);
	await simWith([...accepted(298), ...two], {}, (out) => {
		assert.equal(out.ok, false);
		assert.equal(
			out.lines[out.lines.length - 1],
			'2 rejected inputs are not reviewed',
		);
		assert.ok(!out.lines.some((l) => l.startsWith('needs at least')));
	});
	await simWith([...accepted(118), ...two], {}, (out) => {
		assert.deepEqual(out.lines.slice(-2), [
			'needs at least 300 inputs, has 120',
			'2 rejected inputs are not reviewed',
		]);
	});
});

test('sim passes with reviewed rejections, at 8 of 300 and not at 9', async () => {
	const four = junk(4);
	await simWith([...accepted(296), ...four], allReviewed(four), (out) => {
		assert.equal(out.ok, true);
		assert.equal(
			out.lines[out.lines.length - 1],
			'coverage ok: 300 inputs, 4 rejected and reviewed, 0 of them noise',
		);
	});
	const eight = junk(8);
	await simWith([...accepted(292), ...eight], allReviewed(eight), (out) => {
		assert.equal(out.ok, true);
	});
	const nine = junk(9);
	await simWith([...accepted(291), ...nine], allReviewed(nine), (out) => {
		assert.equal(out.ok, false);
		assert.equal(
			out.lines[out.lines.length - 1],
			'9 of 300 inputs are rejected attempts at an answer, which is 3% or more',
		);
	});
});

test('sim does not count noise toward the 3%, and says how much there was', async () => {
	const noise = junk(20);
	const attempts = junk(28).slice(20);
	const reviewed = {
		...Object.fromEntries(noise.map((i) => [i, 'noise: not an attempt'])),
		...allReviewed(attempts),
	};
	await simWith([...accepted(272), ...noise, ...attempts], reviewed, (out) => {
		assert.equal(out.ok, true);
		assert.equal(
			out.lines[out.lines.length - 1],
			'coverage ok: 300 inputs, 28 rejected and reviewed, 20 of them noise',
		);
	});
	const more = junk(29).slice(20);
	await simWith(
		[...accepted(271), ...noise, ...more],
		{
			...Object.fromEntries(noise.map((i) => [i, 'noise: not an attempt'])),
			...allReviewed(more),
		},
		(out) => {
			assert.equal(out.ok, false);
			assert.equal(
				out.lines[out.lines.length - 1],
				'9 of 300 inputs are rejected attempts at an answer, which is 3% or more',
			);
		},
	);
});

test('sim refuses a crowd that is more than a tenth noise, and accepts exactly a tenth', async () => {
	const review = (inputs: string[]) =>
		Object.fromEntries(inputs.map((i) => [i, 'noise: not an attempt']));
	const tenth = junk(30);
	await simWith([...accepted(270), ...tenth], review(tenth), (out) => {
		assert.equal(out.ok, true);
		assert.equal(
			out.lines[out.lines.length - 1],
			'coverage ok: 300 inputs, 30 rejected and reviewed, 30 of them noise',
		);
	});
	const more = junk(31);
	await simWith([...accepted(269), ...more], review(more), (out) => {
		assert.equal(out.ok, false);
		assert.equal(
			out.lines[out.lines.length - 1],
			'31 of 300 inputs are reviewed as noise, which is more than a tenth',
		);
		assert.ok(!out.lines.some((l) => l.startsWith('coverage ok')));
	});
});

test('sim judges with level 1 and says so when a member has no level yet', async () => {
	const files = edit(readyFiles(), 'sets/sorts.json', (set) => {
		set.entities.push(sampleEntity(60));
	});
	await inFolder(files, (dir) => {
		const out = sim(dir, PROMPT);
		assert.equal(out.lines[0], LEVELS_MISSING);
		assert.equal(out.ok, true);
	});
});

test('sim says when it judged with level 1 for every answer, and not otherwise', async () => {
	await inFolder(readyFiles(), (dir) => {
		assert.ok(!sim(dir, PROMPT).lines.includes(LEVELS_MISSING));
	});
	const stale = edit(readyFiles(), `rarity/${PROMPT}.json`, (r) => {
		r.revision = 2;
	});
	await inFolder(stale, (dir) => {
		const out = sim(dir, PROMPT);
		assert.equal(out.lines[0], LEVELS_MISSING);
		assert.equal(out.ok, true);
	});
});

test('signals names what each signal is missing', async () => {
	const files = edit(
		without(readyFiles(), 'signals/sorts.json'),
		'sets/sorts.json',
		(s) => {
			s.entities = s.entities.slice(0, 3);
		},
	);
	await inFolder(files, async (dir) => {
		const { http } = answering(sources);
		const out = await signals(dir, 'sorts', http, TODAY, NO_SLEEP);
		assert.equal(out.ok, true);
		assert.deepEqual(out.lines, [
			'langs for 1 of 3',
			'views for 1 of 3',
			'so for 1 of 3',
			'no langs: sort-b, sort-c',
			'no views: sort-b, sort-c',
			'no so: sort-b, sort-c',
			'no signal at all: sort-b, sort-c',
		]);
	});
});

test('levels refuses a panel for another revision, with a missing run, or lacking a new answer', async () => {
	const file = `rarity/${PROMPT}.json`;
	const cases: [
		string,
		(files: Record<string, string>) => Record<string, string>,
		string,
	][] = [
		[
			'revision',
			(f) =>
				edit(f, `panel/${PROMPT}.json`, (p) => {
					p.revision = 2;
				}),
			'the panel is for revision 2, the prompt is at revision 1: run the panel again',
		],
		[
			'missing run',
			(f) =>
				edit(f, `panel/${PROMPT}.json`, (p) => {
					p.runs = p.runs.filter((r: { run: number }) => r.run !== 2);
				}),
			'run 2 is missing',
		],
		[
			'new answer',
			(f) => {
				const g = edit(f, 'sets/sorts.json', (s) => {
					s.entities.push(sampleEntity(60));
				});
				return edit(g, `prompts/hard/${PROMPT}.json`, (p) => {
					p.signals = ['panel'];
				});
			},
			`run 1: ${sampleEntity(60).id} is not rated`,
		],
	];
	for (const [name, change, line] of cases) {
		await inFolder(change(readyFiles()), (dir) => {
			const before = read(dir, file);
			const out = levels(dir, PROMPT);
			assert.equal(out.ok, false, name);
			assert.ok(out.lines.includes(line), `${name}: ${out.lines.join(' | ')}`);
			assert.equal(read(dir, file), before, name);
		});
	}
});

test('mark refuses when the checked file does not read, and leaves its marks', async () => {
	const bad = standard({
		set: 'sorts',
		date: TODAY,
		checked: { quicksort: 7 },
	});
	await inFolder({ ...readyFiles(), 'checked/sorts.json': bad }, (dir) => {
		const out = mark(dir, 'sorts', ['sort-b'], TODAY);
		assert.equal(out.ok, false);
		assert.ok(out.lines.length > 0);
		assert.ok(out.lines.every((l) => l.startsWith('checked/sorts.json: ')));
		assert.equal(read(dir, 'checked/sorts.json'), bad);
		assert.ok(!everything(dir).some((f) => f.endsWith('.lock')));
	});
});

test('a command that finds the lock refuses and changes nothing', async () => {
	const ids = memberIds();
	await inFolder(
		{
			...readyFiles(),
			'checked/sorts.json.lock': '',
			[`panel/${PROMPT}.json.lock`]: '',
		},
		(dir) => {
			const before = everything(dir).map((f) => [f, read(dir, f)]);
			const marked = mark(dir, 'sorts', ['sort-b'], TODAY);
			const target = join(dir, 'checked/sorts.json');
			assert.deepEqual(marked, {
				lines: [
					`${target} is being changed by another run of this command; run them one at a time (remove ${target}.lock if no other run is going)`,
				],
				ok: false,
			});
			const added = panelAdd(dir, PROMPT, 3, reply(ids));
			assert.equal(added.ok, false);
			assert.match(
				added.lines[0] ?? '',
				/is being changed by another run of this command/,
			);
			const dropped = panelDrop(dir, PROMPT);
			const toppedUp = panelTopUp(dir, PROMPT, 1, topUpReply([ids[0] ?? '']));
			for (const out of [dropped, toppedUp]) {
				assert.equal(out.ok, false);
				assert.match(
					out.lines[0] ?? '',
					/is being changed by another run of this command/,
				);
			}
			assert.deepEqual(
				everything(dir).map((f) => [f, read(dir, f)]),
				before,
			);
		},
	);
});

test('no lock is left behind after a call, or after the work inside throws', async () => {
	await inFolder(without(readyFiles(), 'checked/sorts.json'), (dir) => {
		mark(dir, 'sorts', ['quicksort'], TODAY);
		panelAdd(dir, PROMPT, 3, reply(memberIds()));
		panelAdd(dir, PROMPT, 3, 'nothing');
		assert.ok(!everything(dir).some((f) => f.endsWith('.lock')));
	});
	await inFolder(
		{
			...without(readyFiles(), 'checked/sorts.json'),
			'checked/sorts.json/keep.txt': 'x',
		},
		(dir) => {
			assert.throws(() => mark(dir, 'sorts', ['quicksort'], TODAY));
			assert.ok(!everything(dir).some((f) => f.endsWith('.lock')));
		},
	);
});

test('a replaced panel names the runs it dropped', async () => {
	const files = edit(readyFiles(), `panel/${PROMPT}.json`, (p) => {
		p.revision = 2;
		p.runs = p.runs.filter((r: { run: number }) => r.run !== 2);
	});
	await inFolder(files, (dir) => {
		const out = panelAdd(dir, PROMPT, 2, reply(memberIds()));
		assert.equal(out.ok, true);
		assert.equal(out.lines.length, 2);
		assert.equal(
			out.lines[1],
			'replaced a panel made for revision 2 (runs 1, 3, 4, 5 dropped)',
		);
	});
});

const names = (n: number, prefix = 'answer'): string[] =>
	Array.from({ length: n }, (_, i) => `${prefix} ${i}`);

test('sim brief prints the fixed wording for a prompt, and refuses an unknown one', async () => {
	await inFolder(readyFiles(), (dir) => {
		const prompt = firstOf(readyTree().prompts);
		const out = simBriefOf(dir, PROMPT);
		assert.equal(out.ok, true);
		assert.equal(out.lines.join('\n'), simBrief(prompt));
		assert.deepEqual(simBriefOf(dir, 'nonesuch'), {
			lines: ['no such prompt: nonesuch'],
			ok: false,
		});
	});
});

test('sim add refuses a bad reply and writes nothing', async () => {
	const refusals: [string, string, RegExp][] = [
		['299 strings', JSON.stringify(names(299)), /at least 300.*299/],
		['not an array', '{"a": 1}', /JSON array/],
		['not JSON', 'here you go', /JSON array/],
		[
			'a number',
			JSON.stringify([...names(150), 7, ...names(150)]),
			/entry 151.*string/,
		],
		[
			'an empty string',
			JSON.stringify([...names(10), '  ', ...names(290)]),
			/entry 11.*empty/,
		],
		[
			'81 characters',
			JSON.stringify([...names(5), 'x'.repeat(81), ...names(295)]),
			/entry 6.*80/,
		],
	];
	for (const [what, text, expected] of refusals) {
		await inFolder(without(readyFiles(), `sim/${PROMPT}.json`), (dir) => {
			const out = simAdd(dir, PROMPT, text);
			assert.equal(out.ok, false, what);
			assert.match(out.lines.join('\n'), expected, what);
			assert.equal(read(dir, `sim/${PROMPT}.json`), null, what);
			assert.ok(!everything(dir).some((f) => f.startsWith('sim/')), what);
		});
	}
	await inFolder(readyFiles(), (dir) => {
		const before = read(dir, `sim/${PROMPT}.json`);
		assert.equal(simAdd(dir, PROMPT, '[]').ok, false);
		assert.equal(read(dir, `sim/${PROMPT}.json`), before);
		assert.equal(simAdd(dir, 'nonesuch', JSON.stringify(names(300))).ok, false);
	});
});

test('sim add writes the record in the standard layout, trimmed, in order, repeats kept', async () => {
	await inFolder(without(readyFiles(), `sim/${PROMPT}.json`), (dir) => {
		const given = [' padded ', 'constructor', ...names(296), 'padded'];
		given.push('constructor');
		const out = simAdd(dir, PROMPT, JSON.stringify(given));
		assert.deepEqual(out, {
			lines: [
				`added 300 inputs to sim/${PROMPT}.json (kept 0 reviews, dropped 0)`,
			],
			ok: true,
		});
		const saved = JSON.parse(read(dir, `sim/${PROMPT}.json`) ?? '');
		assert.deepEqual(Object.keys(saved), ['prompt', 'inputs', 'reviewed']);
		assert.equal(saved.prompt, PROMPT);
		assert.deepEqual(
			saved.inputs,
			given.map((g) => g.trim()),
		);
		assert.deepEqual(saved.reviewed, {});
		assert.deepEqual(
			loadTree(dir).problems.filter((p) => p.file.startsWith('sim/')),
			[],
		);
		assert.deepEqual(fmt(dir), { lines: ['nothing to rewrite'], ok: true });
		assert.ok(
			!everything(dir).some((f) => f.endsWith('.lock') || f.endsWith('.tmp')),
		);
	});
});

test('a second sim add keeps the reviews of inputs that remain and drops the rest', async () => {
	const files = edit(readyFiles(), `sim/${PROMPT}.json`, (s) => {
		s.inputs = names(300);
		s.reviewed = {
			'answer 1': 'kept',
			'answer 2': 'kept too',
			gone: 'no longer typed',
			'other gone': 'no longer typed',
			constructor: 'a real input',
		};
	});
	await inFolder(files, (dir) => {
		const next = [...names(298), ' answer 2 ', 'constructor'];
		const out = simAdd(dir, PROMPT, JSON.stringify(next));
		assert.deepEqual(out.lines, [
			`added 300 inputs to sim/${PROMPT}.json (kept 3 reviews, dropped 2)`,
		]);
		const saved = JSON.parse(read(dir, `sim/${PROMPT}.json`) ?? '');
		assert.deepEqual(saved.reviewed, {
			'answer 1': 'kept',
			'answer 2': 'kept too',
			constructor: 'a real input',
		});
		assert.deepEqual(fmt(dir), { lines: ['nothing to rewrite'], ok: true });
	});
});

test('a sim add that finds no review for constructor does not invent one', async () => {
	await inFolder(without(readyFiles(), `sim/${PROMPT}.json`), (dir) => {
		const out = simAdd(
			dir,
			PROMPT,
			JSON.stringify(['constructor', ...names(299)]),
		);
		assert.equal(out.ok, true);
		assert.deepEqual(
			JSON.parse(read(dir, `sim/${PROMPT}.json`) ?? '').reviewed,
			{},
		);
	});
});

const API = 'https://en.wikipedia.org/w/api.php';
const categoryUrl = (name: string): string =>
	`${API}?action=query&format=json&formatversion=2&list=categorymembers&cmtitle=${encodeURIComponent(`Category:${name}`)}&cmnamespace=0%7C14&cmlimit=500`;

test('fetch category lists pages and subcategories in one request sequence', async () => {
	const { http, asked } = answering((url) =>
		url === categoryUrl('Sorting algorithms') ? fixture('category.json') : null,
	);
	assert.deepEqual(
		await fetchCommand(http, 'category', ['Sorting', 'algorithms']),
		{
			out: {
				pages: ['Bubble sort', 'Quicksort'],
				subcategories: ['Comparison sorts', 'Stable sorts'],
			},
			error: null,
		},
	);
	assert.equal(asked.length, 1);
});

test('fetch category says when there is nothing there, instead of printing an empty list', async () => {
	const { http } = answering((url) =>
		url === categoryUrl('Sorting algorithm')
			? fixture('category-empty.json')
			: null,
	);
	const done = await fetchCommand(http, 'category', ['Sorting algorithm']);
	assert.deepEqual(done, {
		out: null,
		error:
			'no members: check that "Category:Sorting algorithm" exists and is spelled as on the wiki',
	});
});

test('fetch tags prints every name asked for, lower-cased, with null for a tag that does not exist', async () => {
	const { http } = answering((url) =>
		url === tagsUrl(['python', 'zzzz-no-tag'])
			? fixture('tags-missing.json')
			: null,
	);
	const done = await fetchCommand(http, 'tags', [
		'Python',
		'ZZZZ-no-tag',
		'python',
	]);
	assert.deepEqual(done, {
		out: { python: 2204398, 'zzzz-no-tag': null },
		error: null,
	});
	assert.deepEqual(Object.keys(done?.out as object), ['python', 'zzzz-no-tag']);
});

test('fetch summary says when the article is missing, instead of printing null', async () => {
	const { http } = answering((url) =>
		url === summaryUrl('Quicksort') ? fixture('summary.json') : null,
	);
	const found = await fetchCommand(http, 'summary', ['Quicksort']);
	assert.equal(found?.error, null);
	assert.equal(field(found?.out, 'title'), 'Quicksort');
	assert.deepEqual(await fetchCommand(http, 'summary', ['Quicksrt']), {
		out: null,
		error:
			'no article titled "Quicksrt" on English Wikipedia: check the spelling, or look for it with: fetch.ts search <text>',
	});
});

test('fetch does not know a command it was not given', async () => {
	const { http } = answering(() => null);
	assert.equal(await fetchCommand(http, 'nonesuch', []), undefined);
});

test('signals names a Stack Overflow tag that does not exist', async () => {
	const files = edit(
		without(readyFiles(), 'signals/sorts.json'),
		'sets/sorts.json',
		(s) => {
			s.entities = s.entities.slice(0, 2);
			s.entities[1].lookup = { so: 'No-Such-Tag' };
		},
	);
	await inFolder(files, async (dir) => {
		const { http } = answering((url) =>
			url === tagsUrl(['no-such-tag', 'quicksort'])
				? fixture('tags.json')
				: sources(url),
		);
		const out = await signals(dir, 'sorts', http, TODAY, NO_SLEEP);
		assert.equal(out.ok, true);
		assert.ok(
			out.lines.includes('no such Stack Overflow tag: sort-b ("No-Such-Tag")'),
			out.lines.join('\n'),
		);
		assert.ok(out.lines.includes('so for 2 of 2'));
	});
});

test('sim reads its arguments, and anything left over is usage before any work is done', () => {
	assert.deepEqual(simArgs(['h-x']), { verb: 'judge', prompt: 'h-x' });
	assert.deepEqual(simArgs(['brief', 'h-x']), { verb: 'brief', prompt: 'h-x' });
	assert.deepEqual(simArgs(['add', 'h-x', 'f.json']), {
		verb: 'add',
		prompt: 'h-x',
		file: 'f.json',
	});
	for (const bad of [
		['add', 'h-x', 'f.json', 'extra'],
		['brief', 'h-x', 'extra'],
		['add', 'h-x'],
		['brief'],
		['h-x', 'extra'],
		[],
	]) {
		assert.deepEqual(simArgs(bad), { verb: 'usage' }, bad.join(' '));
	}
});

const STOOGE = (): string => fixture('article-found.json');
const articleHttp = () =>
	answering((url) =>
		url === articleUrl('Stooge sort')
			? STOOGE()
			: url === articleUrl('Zzyzx sort that does not exist')
				? fixture('article-missing.json')
				: null,
	).http;
const noArticle = (t: string): string =>
	`no article titled "${t}" on English Wikipedia: check the spelling, or look for it with: fetch.ts search <text>`;

test('fetch article prints the title, a blank line and the whole text, as text', async () => {
	const done = await fetchCommand(articleHttp(), 'article', ['Stooge', 'sort']);
	assert.equal(done?.error, null);
	assert.equal(typeof done?.out, 'string');
	const lines = String(done?.out).split('\n');
	assert.equal(lines[0], 'Stooge sort');
	assert.equal(lines[1], '');
	assert.ok(
		lines[2]?.startsWith('Stooge sort is a recursive sorting algorithm'),
	);
	assert.ok(String(done?.out).includes('== External links =='));
	assert.deepEqual(
		await fetchCommand(articleHttp(), 'article', [
			'Zzyzx sort that does not exist',
		]),
		{ out: null, error: noArticle('Zzyzx sort that does not exist') },
	);
});

test('fetch find prints each matching paragraph under its heading', async () => {
	const done = await fetchCommand(articleHttp(), 'find', [
		'Stooge sort',
		'Rivest',
		'Stein',
	]);
	assert.equal(done?.error, null);
	assert.ok(String(done?.out).startsWith('[Sources]\nCormen, Thomas H.;'));
	assert.ok(
		String(done?.out).endsWith('.'),
		JSON.stringify(String(done?.out).slice(-20)),
	);
	const opening = await fetchCommand(articleHttp(), 'find', [
		'Stooge sort',
		'recursive',
	]);
	assert.ok(
		String(opening?.out).startsWith('[opening]\nStooge sort is a recursive'),
	);
});

test('fetch find says what it did not find, and needs terms', async () => {
	assert.deepEqual(
		await fetchCommand(articleHttp(), 'find', [
			'Stooge sort',
			'nonesuch',
			'zebra',
		]),
		{
			out: null,
			error:
				'no paragraph, list item, table row or infobox row of "Stooge sort" contains all of: nonesuch, zebra (a term matches whole words only)',
		},
	);
	assert.equal(
		await fetchCommand(articleHttp(), 'find', ['Stooge sort']),
		undefined,
	);
	assert.equal(await fetchCommand(articleHttp(), 'find', []), undefined);
	assert.deepEqual(
		await fetchCommand(articleHttp(), 'find', [
			'Zzyzx sort that does not exist',
			'x',
		]),
		{ out: null, error: noArticle('Zzyzx sort that does not exist') },
	);
});

function candidatesOf(out: { lines: string[] }): string[] {
	const line = out.lines.find((l) =>
		l.startsWith('egg candidates, rarest first: '),
	);
	assert.ok(line, out.lines.join(' | '));
	const list = line.slice('egg candidates, rarest first: '.length);
	return list === 'none'
		? []
		: list.split('), ').map((c, i, all) => (i < all.length - 1 ? `${c})` : c));
}

test('levels lists egg candidates from levels 5 to 7, rarest first, with editions and the panel mean', async () => {
	const ready = readyFiles();
	const rows = (JSON.parse(ready[`rarity/${PROMPT}.json`] ?? '').answers ??
		[]) as {
		id: string;
		auto: number;
	}[];
	const wanted = rows.filter((r) => r.auto >= 5 && r.auto <= 7);
	const cut = wanted[0];
	assert.ok(cut);
	const files = edit(
		edit(
			edit(ready, 'sets/sorts.json', (set) => {
				const e = set.entities.find((x: { id: string }) => x.id === cut.id);
				e.label = 'A label of twenty-one';
			}),
			`panel/${PROMPT}.json`,
			(panel) => {
				for (const id of memberIds().slice(16)) {
					[0, 0, 1, 0, 0].forEach((v, i) => {
						panel.runs[i].familiarity[id] = v;
					});
				}
			},
		),
		`sim/${PROMPT}.json`,
		() => {},
	);
	await inFolder(without(files, `rarity/${PROMPT}.json`), (dir) => {
		const out = levels(dir, PROMPT);
		assert.equal(out.ok, true);
		const written = JSON.parse(read(dir, `rarity/${PROMPT}.json`) ?? '')
			.answers as {
			id: string;
			auto: number;
		}[];
		const labels = new Map(
			(
				JSON.parse(read(dir, 'sets/sorts.json') ?? '').entities as {
					id: string;
					label: string;
				}[]
			).map((e) => [e.id, e.label]),
		);
		const signals = JSON.parse(read(dir, 'signals/sorts.json') ?? '').entities;
		const panel = JSON.parse(read(dir, `panel/${PROMPT}.json`) ?? '').runs as {
			familiarity: Record<string, number>;
		}[];
		const expected = written
			.filter(
				(r) =>
					r.auto >= 5 &&
					r.auto <= 7 &&
					Array.from(labels.get(r.id) ?? '').length <= 20,
			)
			.reverse()
			.map((r) => {
				const mean =
					panel.reduce((sum, run) => sum + (run.familiarity[r.id] ?? 0), 0) /
					panel.length;
				return `${labels.get(r.id)} (level ${r.auto}, ${signals[r.id].langs} editions, panel ${mean.toFixed(1)})`;
			});
		assert.deepEqual(candidatesOf(out), expected);
		const text = candidatesOf(out).join('\n');
		assert.ok(!text.includes('A label of twenty-one'));
		assert.ok(
			candidatesOf(out).some((c) => c.includes('panel 0.2')),
			text,
		);
		for (const level of [5, 6, 7])
			assert.ok(text.includes(`(level ${level},`), text);
		const levelsInOrder = candidatesOf(out).map((c) =>
			Number(/level (\d)/.exec(c)?.[1]),
		);
		assert.deepEqual(
			levelsInOrder,
			[...levelsInOrder].sort((a, b) => b - a),
		);
	});
});

test('levels lists answers made equal as one tie on a single level', async () => {
	const ids = memberIds().slice(-3);
	const [first] = ids;
	assert.ok(first);
	const files = edit(
		edit(
			without(readyFiles(), `rarity/${PROMPT}.json`),
			'signals/sorts.json',
			(signals) => {
				for (const id of ids)
					signals.entities[id] = { ...signals.entities[first] };
			},
		),
		`panel/${PROMPT}.json`,
		(panel) => {
			for (const run of panel.runs)
				for (const id of ids) run.familiarity[id] = run.familiarity[first];
		},
	);
	await inFolder(files, (dir) => {
		const out = levels(dir, PROMPT);
		assert.equal(out.ok, true, out.lines.join(' | '));
		const rows = JSON.parse(read(dir, `rarity/${PROMPT}.json`) ?? '')
			.answers as { id: string; auto: number }[];
		const mine = rows.filter((r) => ids.includes(r.id));
		assert.equal(new Set(mine.map((r) => r.auto)).size, 1);
		const lines = out.lines.filter((l) => l.startsWith('tied on level'));
		assert.deepEqual(lines, [
			`tied on level ${mine[0]?.auto}: ${mine.map((r) => r.id).join(', ')}`,
		]);
	});
});

test('levels says there are no egg candidates when none is on levels 5 to 7', async () => {
	const files = edit(
		without(readyFiles(), `rarity/${PROMPT}.json`),
		'sets/sorts.json',
		(set) => {
			for (const e of set.entities)
				e.label = `${e.label} with a name far too long`;
		},
	);
	await inFolder(files, (dir) => {
		assert.ok(
			levels(dir, PROMPT).lines.includes('egg candidates, rarest first: none'),
		);
	});
});

test('levels names the popular picks the panel gave, most runs first, ties in rarity order', async () => {
	const ids = memberIds();
	const [a, b, c] = [ids[3], ids[10], ids[20]];
	assert.ok(a && b && c);
	const counts: [string, number[]][] = [
		[a, [0, 1, 2, 3, 4]],
		[b, [0, 1]],
		[c, [2, 3]],
	];
	const files = edit(
		without(readyFiles(), `rarity/${PROMPT}.json`),
		`panel/${PROMPT}.json`,
		(panel) => {
			for (const [id, runs] of counts) {
				for (const r of runs) panel.runs[r].picks.push(id);
			}
		},
	);
	await inFolder(files, (dir) => {
		const out = levels(dir, PROMPT);
		assert.equal(out.ok, true, out.lines.join(' | '));
		const rows = JSON.parse(read(dir, `rarity/${PROMPT}.json`) ?? '')
			.answers as {
			id: string;
		}[];
		const at = (id: string) => rows.findIndex((r) => r.id === id);
		const tied = [b, c].sort((x, y) => at(x) - at(y));
		const line = out.lines.find((l) => l.startsWith('named as a popular pick'));
		assert.equal(
			line,
			`named as a popular pick by the panel: ${a} (5 of 5 runs), ${tied[0]} (2 of 5 runs), ${tied[1]} (2 of 5 runs)`,
		);
		const pickLine = out.lines.findIndex((l) => l.startsWith('pick? '));
		if (pickLine >= 0) {
			assert.equal(out.lines[pickLine + 1], line);
		}
	});
});

test('levels has no popular-pick line when no run names one', async () => {
	await inFolder(without(readyFiles(), `rarity/${PROMPT}.json`), (dir) => {
		const out = levels(dir, PROMPT);
		assert.ok(!out.lines.some((l) => l.startsWith('named as a popular pick')));
	});
});

test('judge says what a player who typed each input would get', async () => {
	await inFolder(readyFiles(), (dir) => {
		const before = everything(dir).map((f) => [f, read(dir, f)]);
		assert.deepEqual(
			judge(dir, PROMPT, [
				'quicksort',
				'Sort AB',
				'Sort AN',
				'quiksort',
				'sort x y',
				'wrong 1',
				'Wrong 5',
				'idk',
			]),
			{
				lines: [
					'quicksort → Quicksort (level 1)',
					'Sort AB → Sort AB (level 4)',
					'Sort AN → Sort AN (level 8) (Easter egg)',
					'quiksort → did you mean Quicksort?',
					'sort x y → choose: Sort X, Sort Y',
					'wrong 1 → known wrong answer: Not a sorting algorithm, only a test answer number 1',
					'Wrong 5 → known wrong answer: Not a sorting algorithm, only a test answer number 5 (not shown to players)',
					'idk → not on the list',
				],
				ok: true,
			},
		);
		assert.deepEqual(
			everything(dir).map((f) => [f, read(dir, f)]),
			before,
		);
	});
});

test('judge --at-zero says what the round records when the clock reaches zero', async () => {
	await inFolder(readyFiles(), (dir) => {
		assert.deepEqual(
			judge(
				dir,
				PROMPT,
				[
					'quicksort',
					'Sort AN',
					'quiksort',
					'sort x y',
					'wrong 1',
					'Wrong 5',
					'idk',
				],
				true,
			),
			{
				lines: [
					'quicksort → Quicksort (level 1)',
					'Sort AN → Sort AN (level 8) (Easter egg)',
					'quiksort → Quicksort (level 1), counted when time runs out',
					'sort x y → no answer when time runs out',
					'wrong 1 → no answer when time runs out',
					'Wrong 5 → no answer when time runs out',
					'idk → no answer when time runs out',
				],
				ok: true,
			},
		);
		assert.deepEqual(judge(dir, PROMPT, ['quiksort'], false).lines, [
			'quiksort → did you mean Quicksort?',
		]);
	});
});

test('judge with levels missing or out of date reads level 1 for every answer, and says so first', async () => {
	await inFolder(without(readyFiles(), `rarity/${PROMPT}.json`), (dir) => {
		assert.deepEqual(judge(dir, PROMPT, ['Sort AB', 'Sort AN']), {
			lines: [
				'levels are missing or out of date: every level below reads 1',
				'Sort AB → Sort AB (level 1)',
				'Sort AN → Sort AN (level 1) (Easter egg)',
			],
			ok: true,
		});
	});
});

test("pinned results for a prompt that does not compile are the compiler's problems", async () => {
	const clash = edit(readyFiles(), 'sets/sorts.json', (s) => {
		s.entities[1].aliases = ['Sort C'];
	});
	await inFolder(clash, (dir) => {
		const { tree } = loadTree(dir);
		const prompt = tree.prompts.find((p) => p.id === PROMPT);
		assert.ok(prompt);
		assert.deepEqual(pinnedResults(tree, prompt, [['quicksort', 'no']]), {
			problems: ['key sortc belongs to both sort-b and sort-c'],
		});
	});
});

test('judge refuses an unknown prompt and a prompt that does not compile', async () => {
	await inFolder(readyFiles(), (dir) => {
		assert.deepEqual(judge(dir, 'nonesuch', ['quicksort']), {
			lines: ['no such prompt: nonesuch'],
			ok: false,
		});
	});
	const clash = edit(readyFiles(), 'sets/sorts.json', (s) => {
		s.entities[1].aliases = ['Sort C'];
	});
	await inFolder(clash, (dir) => {
		assert.deepEqual(judge(dir, PROMPT, ['quicksort']), {
			lines: ['key sortc belongs to both sort-b and sort-c'],
			ok: false,
		});
	});
});

test('the judge command prints its usage when given no input', () => {
	const run = spawnSync(process.execPath, ['tools/content/judge.ts', PROMPT], {
		encoding: 'utf8',
	});
	assert.equal(run.status, 1);
	assert.deepEqual(run.stderr.trim().split('\n'), [
		'usage: node tools/content/judge.ts <prompt> [--at-zero] <input…> | --pinned',
		'without --at-zero each line is what a player gets while time remains; with it, what the round records when the clock reaches zero',
	]);
});

test('fetch usage shows that a title of several words needs quotes', () => {
	assert.ok(fetchUsage().includes('find "<title>" <term…>'));
	assert.ok(fetchUsage().includes('article "<title>"'));
});

test('review ends by naming the answers it could not compare', async () => {
	const { http } = answering((url) =>
		url === articleUrl('Quicksort')
			? articleReply('Quicksort', STAND_IN, 'Q486598')
			: null,
	);
	await inFolder(readyFiles({ answers: 18 }), async (dir) => {
		const out = await review(dir, 'sorts', http);
		const ids = Array.from({ length: 17 }, (_, k) => sampleEntity(k + 1).id);
		assert.equal(
			out.lines.at(-1),
			`not compared, no article: ${ids.join(', ')}`,
		);
	});
	const all = edit(readyFiles({ answers: 18 }), 'sets/sorts.json', (s) => {
		s.entities = s.entities.slice(0, 1);
	});
	await inFolder(all, async (dir) => {
		const out = await review(dir, 'sorts', http);
		assert.ok(!out.lines.some((l) => l.startsWith('not compared')));
	});
});

const loosely = (files: Record<string, string>, file: string): string =>
	JSON.stringify(JSON.parse(files[file] ?? ''));

test('fmt with file names rewrites only those, by either spelling of the path', async () => {
	const files = readyFiles();
	const loose = {
		...files,
		'sets/sorts.json': loosely(files, 'sets/sorts.json'),
		'signals/sorts.json': loosely(files, 'signals/sorts.json'),
	};
	await inFolder(loose, (dir) => {
		const out = fmt(dir, ['sets/sorts.json', join(dir, 'sets/sorts.json')]);
		assert.deepEqual(out, { lines: ['rewrote sets/sorts.json'], ok: true });
		assert.equal(read(dir, 'sets/sorts.json'), files['sets/sorts.json']);
		assert.equal(read(dir, 'signals/sorts.json'), loose['signals/sorts.json']);
		assert.deepEqual(fmt(dir, ['sets/sorts.json']), {
			lines: ['nothing to rewrite'],
			ok: true,
		});
	});
});

test('fmt accepts a path typed from the repository root', async () => {
	const files = readyFiles();
	const loose = {
		...files,
		'sets/sorts.json': loosely(files, 'sets/sorts.json'),
	};
	await inFolder(loose, (dir) => {
		const here = process.cwd();
		const parent = dirname(dir);
		process.chdir(parent);
		try {
			const out = fmt(basename(dir), [`${basename(dir)}/sets/sorts.json`]);
			assert.deepEqual(out, { lines: ['rewrote sets/sorts.json'], ok: true });
		} finally {
			process.chdir(here);
		}
	});
});

test('fmt refuses every name that is not an existing content file and then writes nothing', async () => {
	const files = readyFiles();
	const loose = {
		...files,
		'sets/sorts.json': loosely(files, 'sets/sorts.json'),
		'cache/page.json': '{"a":1}',
		'work/draft.json': '{"a":1}',
		'notes.txt': 'hello',
		'sets/broken.json': '{ nope',
	};
	await inFolder(loose, (dir) => {
		const bad = [
			'../outside.json',
			'/etc/hosts',
			'notes.txt',
			'cache/page.json',
			'work/draft.json',
			'sets/missing.json',
			'sets/broken.json',
		];
		const out = fmt(dir, ['sets/sorts.json', ...bad]);
		assert.equal(out.ok, false);
		assert.equal(out.lines.length, bad.length);
		assert.ok(out.lines.includes('not valid JSON: sets/broken.json'));
		assert.ok(out.lines.includes('no such file: sets/missing.json'));
		assert.ok(out.lines.includes('not a content file: notes.txt'));
		assert.ok(out.lines.includes('not a content file: cache/page.json'));
		assert.ok(out.lines.includes('not a content file: work/draft.json'));
		assert.ok(
			out.lines.includes('outside the content folder: ../outside.json'),
		);
		assert.equal(read(dir, 'sets/sorts.json'), loose['sets/sorts.json']);
		for (const name of bad) {
			const one = fmt(dir, ['sets/sorts.json', name]);
			assert.equal(one.ok, false, name);
			assert.equal(read(dir, 'sets/sorts.json'), loose['sets/sorts.json']);
		}
	});
});

test('checkArgs reads the folder and the names', () => {
	const usage = { verb: 'usage' };
	assert.deepEqual(checkArgs([]), {
		verb: 'check',
		dir: 'content',
		only: null,
	});
	assert.deepEqual(checkArgs(['x']), { verb: 'check', dir: 'x', only: null });
	assert.deepEqual(checkArgs(['--only', 'a', 'b']), {
		verb: 'check',
		dir: 'content',
		only: ['a', 'b'],
	});
	assert.deepEqual(checkArgs(['x', '--only', 'a']), {
		verb: 'check',
		dir: 'x',
		only: ['a'],
	});
	assert.deepEqual(checkArgs(['--only']), usage);
	assert.deepEqual(checkArgs(['x', '--only']), usage);
	assert.deepEqual(checkArgs(['x', 'y']), usage);
	assert.deepEqual(checkArgs(['x', '--only', 'a', '--only', 'b']), usage);
	assert.deepEqual(checkArgs(['--only', '--only']), usage);
});

test("check --only reports one author and ignores another author's draft", async () => {
	const draft = {
		...readyFiles(),
		'sets/draft.json': standard({ id: 'draft' }),
	};
	await inFolder(draft, (dir) => {
		const whole = checkCommand(dir, null);
		assert.equal(whole.ok, false);
		assert.match(whole.lines.at(-1) ?? '', /^content: \d+ problems$/);
		const mine = checkCommand(dir, ['sorts', 'h-sorting-algorithm']);
		assert.equal(mine.ok, true);
		assert.equal(mine.lines.length, 1);
		assert.match(
			mine.lines[0] ?? '',
			/^content ok for sorts, h-sorting-algorithm \(\d+ problems in other files\)$/,
		);
	});
	await inFolder(readyFiles(), (dir) => {
		assert.deepEqual(checkCommand(dir, ['sorts']), {
			lines: ['content ok for sorts'],
			ok: true,
		});
	});
	const broken = edit(readyFiles(), 'sets/sorts.json', (s) => {
		s.reviewBy = s.asOf;
	});
	await inFolder(broken, (dir) => {
		const out = checkCommand(dir, ['sorts']);
		assert.equal(out.ok, false);
		assert.equal(out.lines.at(-1), 'content: 1 problems for sorts');
		assert.equal(out.lines.length, 2);
		assert.match(out.lines[0] ?? '', /^sets\/sorts\.json: reviewBy: /);
	});
});

function withSpare(files: Record<string, string>): Record<string, string> {
	const set = edit(
		{ ...files, 'sets/spare.json': files['sets/sorts.json'] ?? '' },
		'sets/spare.json',
		(s) => {
			s.id = 'spare';
			s.entities = Array.from({ length: 40 }, (_, k) => sampleEntity(900 + k));
		},
	);
	return edit(
		{
			...set,
			'prompts/hard/h-spare.json':
				files['prompts/hard/h-sorting-algorithm.json'] ?? '',
		},
		'prompts/hard/h-spare.json',
		(p) => {
			p.id = 'h-spare';
			p.set = 'spare';
			p.track = 'languages';
		},
	);
}

test("check --only does not run another prompt's own rules, and says so", async () => {
	await inFolder(withSpare(readyFiles()), (dir) => {
		const whole = checkCommand(dir, null);
		assert.equal(whole.ok, false);
		assert.ok(
			whole.lines.some((l) => l.startsWith('prompts/hard/h-spare.json')),
		);
		assert.deepEqual(checkCommand(dir, ['sorts']), {
			lines: ['content ok for sorts (other prompts not checked)'],
			ok: true,
		});
		const spare = checkCommand(dir, ['h-spare']);
		assert.equal(spare.ok, false);
		assert.ok(
			spare.lines.some((l) => l.startsWith('prompts/hard/h-spare.json')),
		);
	});
});

test('check --only still reports a collision between two sets to both authors', async () => {
	const files = edit(withSpare(readyFiles()), 'sets/spare.json', (s) => {
		s.entities[0].id = 'quicksort';
	});
	await inFolder(files, (dir) => {
		for (const name of ['sorts', 'spare']) {
			const out = checkCommand(dir, [name]);
			assert.equal(out.ok, false, name);
			assert.ok(
				out.lines.some((l) => /quicksort is in two sets/.test(l)),
				`${name}: ${out.lines.join('\n')}`,
			);
		}
	});
});

test('check.ts takes a folder and --only, and exits by the result', async () => {
	const run = (dir: string, args: string[]) =>
		spawnSync(process.execPath, ['tools/content/check.ts', dir, ...args], {
			encoding: 'utf8',
		});
	const draft = {
		...readyFiles(),
		'sets/draft.json': standard({ id: 'draft' }),
	};
	await inFolder(draft, (dir) => {
		const all = run(dir, []);
		assert.equal(all.status, 1);
		const mine = run(dir, ['--only', 'sorts']);
		assert.equal(mine.status, 0);
		assert.match(
			mine.stdout,
			/^content ok for sorts \(\d+ problems in other files\)\n$/,
		);
	});
	await inFolder(readyFiles(), (dir) => {
		assert.match(run(dir, []).stdout, /^content ok: 1 prompts, 1 ready\n$/);
	});
});

test('check --only refuses a name that is neither a set nor a prompt', async () => {
	await inFolder(readyFiles(), (dir) => {
		const out = checkCommand(dir, ['sorts', 'sortz', 'h-sortng']);
		assert.deepEqual(out, {
			lines: [
				'no set or prompt named sortz',
				'no set or prompt named h-sortng',
			],
			ok: false,
		});
		assert.equal(checkCommand(dir, ['h-sorting-algorithm']).ok, true);
	});
	const unparsed = { ...readyFiles(), 'sets/draft.json': '{ nope' };
	await inFolder(unparsed, (dir) => {
		assert.equal(
			checkCommand(dir, ['draft']).lines[0]?.startsWith('no set'),
			false,
		);
	});
});

const sectionFiles = (link: string): Record<string, string> =>
	edit(readyFiles(), 'sets/sorts.json', (s) => {
		s.entities[1].wikidata = 'Q1';
		s.entities[1].link = link;
	});

const sectionReview = (link: string) => {
	const { http } = answering((url) =>
		url === articleUrl('Quicksort')
			? articleReply('Quicksort', STAND_IN, 'Q486598')
			: null,
	);
	return inFolder(sectionFiles(link), (dir) => review(dir, 'sorts', http));
};

test('review does not compare the item of an answer whose link is a section', async () => {
	const out = await sectionReview(
		'https://en.wikipedia.org/wiki/Quicksort#Algorithm',
	);
	assert.equal(out.ok, true, out.lines.join('\n'));
	assert.ok(!out.lines.some((l) => l.includes('ITEM DIFFERS')));
	assert.ok(
		out.lines.includes('  section of "Quicksort": its item is not compared'),
		out.lines.join('\n'),
	);
	const bare = await sectionReview('https://en.wikipedia.org/wiki/Quicksort');
	assert.equal(bare.ok, false);
	assert.ok(
		bare.lines.includes(
			'  ITEM DIFFERS: Q486598 is not Q1; one of the two is wrong',
		),
	);
	const hash = await sectionReview('https://en.wikipedia.org/wiki/Quicksort#');
	assert.equal(hash.ok, false);
	assert.ok(!hash.lines.some((l) => l.includes('section of')));
});

test('review treats a lookup.wiki with a sectioned link as a section too', async () => {
	const files = edit(readyFiles(), 'sets/sorts.json', (s) => {
		s.entities[1].wikidata = 'Q1';
		s.entities[1].lookup = { wiki: 'Quicksort' };
		s.entities[1].link = 'https://en.wikipedia.org/wiki/Elsewhere#Part';
	});
	const { http } = answering((url) =>
		url === articleUrl('Quicksort')
			? articleReply('Quicksort', STAND_IN, 'Q486598')
			: null,
	);
	const out = await inFolder(files, (dir) => review(dir, 'sorts', http));
	assert.equal(out.ok, true, out.lines.join('\n'));
	assert.ok(
		out.lines.includes('  section of "Quicksort": its item is not compared'),
	);
});

test('signals prints no Stack Overflow line for a set that only standard prompts use', async () => {
	const files = edit(
		edit(
			without(readyFiles({ round: 'standard' }), 'signals/sorts.json'),
			'sets/sorts.json',
			(s) => {
				s.entities = s.entities.slice(0, 3);
			},
		),
		'prompts/standard/s-sorting-algorithm.json',
		(p) => {
			p.signals = ['panel', 'views', 'langs'];
		},
	);
	await inFolder(files, async (dir) => {
		const { http } = answering(sources);
		const out = await signals(dir, 'sorts', http, TODAY, NO_SLEEP);
		assert.equal(out.ok, true);
		assert.ok(
			!out.lines.some((l) => /\bso\b|Stack Overflow/.test(l)),
			out.lines.join('\n'),
		);
		assert.ok(out.lines.includes('no langs: sort-b, sort-c'));
		const saved = JSON.parse(read(dir, 'signals/sorts.json') ?? '');
		assert.equal(saved.entities.quicksort.so, 3249);
	});
});

const PINNED_FILE = 'pinned/h-sorting-algorithm.json';

const FIVE = [
	['Sort B', 'accept sort-b'],
	['Srot B', 'ask sort-b'],
	['Sort BC', 'choice'],
	['Binary tree', 'wrong'],
	['idk', 'no'],
];

function withWrong(files: Record<string, string>): Record<string, string> {
	return edit(files, 'prompts/hard/h-sorting-algorithm.json', (p) => {
		p.invalid = [
			{ id: 'bad', forms: ['Binary tree'], reason: 'r', duringPlay: true },
		];
	});
}

async function pinnedRun(
	files: Record<string, string>,
	pinned: string | null,
): Promise<ReturnType<typeof judgePinned>> {
	return inFolder(
		pinned === null ? files : { ...files, [PINNED_FILE]: pinned },
		(dir) => judgePinned(dir, PROMPT, join(dir, PINNED_FILE)),
	);
}

test('judgePinned says ok for each pair that holds, one of each of the five expectations', async () => {
	const out = await pinnedRun(withWrong(readyFiles()), JSON.stringify(FIVE));
	assert.deepEqual(out, {
		lines: [
			'ok  Sort B → accept sort-b',
			'ok  Srot B → ask sort-b',
			'ok  Sort BC → choice',
			'ok  Binary tree → wrong',
			'ok  idk → no',
			'pinned ok: 5 inputs',
		],
		ok: true,
	});
});

test('judgePinned names the pair that differs and what it got, and fails', async () => {
	const out = await pinnedRun(
		readyFiles(),
		JSON.stringify([
			['Sort B', 'no'],
			['idk', 'no'],
		]),
	);
	assert.deepEqual(out, {
		lines: [
			'DIFFERS  Sort B: expected no, got accept sort-b',
			'ok  idk → no',
			'pinned: 1 of 2 inputs differ',
		],
		ok: false,
	});
});

test('judgePinned runs a draft prompt, judging with level 1', async () => {
	const out = await pinnedRun(
		sampleFiles(),
		JSON.stringify([['Sort B', 'accept sort-b']]),
	);
	assert.deepEqual(out, {
		lines: ['ok  Sort B → accept sort-b', 'pinned ok: 1 inputs'],
		ok: true,
	});
});

test('judgePinned refuses a missing file, invalid JSON and a malformed pair', async () => {
	const missing = await pinnedRun(readyFiles(), null);
	assert.equal(missing.ok, false);
	assert.equal(missing.lines.length, 1);
	assert.ok(missing.lines[0]?.includes(PINNED_FILE));
	const notJson = await pinnedRun(readyFiles(), '[["Sort B",');
	assert.equal(notJson.ok, false);
	assert.ok(notJson.lines[0]?.includes('not valid JSON'));
	for (const bad of [[['x']], [['x', 'maybe']], {}]) {
		const out = await pinnedRun(readyFiles(), JSON.stringify(bad));
		assert.equal(out.ok, false, JSON.stringify(bad));
		assert.ok(out.lines[0]?.includes('[input, expected]'), JSON.stringify(bad));
	}
	const nobody = await inFolder(readyFiles(), (dir) =>
		judgePinned(dir, 'h-nonesuch', join(dir, PINNED_FILE)),
	);
	assert.deepEqual(nobody, {
		lines: ['no such prompt: h-nonesuch'],
		ok: false,
	});
});

test('judge.ts --pinned reads its arguments: alone it runs the file, with an input or --at-zero it is a usage error', async () => {
	const script = join(process.cwd(), 'tools/content/judge.ts');
	const files = Object.fromEntries([
		...Object.entries(withWrong(readyFiles())).map(([file, text]) => [
			`content/${file}`,
			text,
		]),
		[`tests/content/${PINNED_FILE}`, JSON.stringify(FIVE)],
	]);
	await inFolder(files, (dir) => {
		const run = (...args: string[]) =>
			spawnSync(process.execPath, [script, ...args], {
				cwd: dir,
				encoding: 'utf8',
			});
		const alone = run('h-sorting-algorithm', '--pinned');
		assert.equal(alone.status, 0, alone.stderr);
		assert.ok(alone.stdout.trimEnd().endsWith('pinned ok: 5 inputs'));
		for (const args of [
			['h-sorting-algorithm', '--pinned', 'quicksort'],
			['h-sorting-algorithm', '--pinned', '--at-zero'],
			['--pinned'],
		]) {
			const done = run(...args);
			assert.equal(done.status, 1, args.join(' '));
			assert.ok(
				done.stderr.startsWith('usage: node tools/content/judge.ts'),
				args.join(' '),
			);
			assert.ok(done.stderr.includes('--pinned'));
		}
	});
});

function countsFiles(
	inputs: string[],
	files = readyFiles(),
): Record<string, string> {
	const withWrong = edit(files, `prompts/hard/${PROMPT}.json`, (p) => {
		p.invalid = [
			{ id: 'bad', forms: ['Binary tree'], reason: 'r', duringPlay: true },
		];
	});
	return edit(withWrong, `sim/${PROMPT}.json`, (s) => {
		s.inputs = inputs;
		s.reviewed = {};
	});
}

test('sim --counts lists the answers typed, most first, ties by label, with a closing line', async () => {
	const inputs = [
		...Array(3).fill('Sort C'),
		...Array(2).fill('sort d'),
		...Array(2).fill('Sort B'),
		'Quicksort',
		'Srot E',
		'Binary tree',
		'idk',
		'Sort BC',
	];
	await inFolder(countsFiles(inputs), (dir) => {
		assert.deepEqual(simCounts(dir, PROMPT), {
			lines: [
				'typed, of 12 inputs:',
				'   3  Sort C',
				'   2  Sort B',
				'   2  Sort D',
				'   1  Quicksort',
				'   1  Sort E',
				'5 answers typed at least once; 35 of 40 never typed',
			],
			ok: true,
		});
	});
});

test('sim --counts says so when levels are stale, and refuses what sim refuses', async () => {
	const missing = without(countsFiles(['Sort B']), `rarity/${PROMPT}.json`);
	await inFolder(missing, (dir) => {
		const out = simCounts(dir, PROMPT);
		assert.equal(out.lines[0], LEVELS_MISSING);
		assert.equal(out.lines[1], 'typed, of 1 inputs:');
		assert.equal(out.ok, true);
		assert.deepEqual(simCounts(dir, 'nonesuch'), {
			lines: ['no such prompt: nonesuch'],
			ok: false,
		});
	});
	await inFolder(without(readyFiles(), `sim/${PROMPT}.json`), (dir) => {
		assert.deepEqual(simCounts(dir, PROMPT), {
			lines: ['no sim file'],
			ok: false,
		});
	});
});

test('sim --counts is read from its arguments, and is usage with brief, add or anything after it', () => {
	assert.deepEqual(simArgs(['h-x', '--counts']), {
		verb: 'counts',
		prompt: 'h-x',
	});
	for (const bad of [
		['--counts'],
		['brief', '--counts'],
		['add', 'h-x', '--counts'],
		['brief', 'h-x', '--counts'],
		['h-x', '--counts', 'extra'],
		['--counts', 'h-x'],
	]) {
		assert.deepEqual(simArgs(bad), { verb: 'usage' }, bad.join(' '));
	}
});

const idOf = (label: string): string => label.toLowerCase().replace(' ', '-');

test('levels --list names each level in order, with a pick, a move and an egg, and writes nothing', async () => {
	const base = await inFolder(readyFiles(), (dir) =>
		levelsList(dir, PROMPT).lines.map((l) =>
			l.replace(/^level \d \(\d+\):\s?/, '').split(', '),
		),
	);
	const pick = base[0]?.[0];
	const moved = base[3]?.[0];
	const egg = base[4]?.[0];
	assert.ok(pick && moved && egg);
	const files = edit(readyFiles(), `prompts/hard/${PROMPT}.json`, (p) => {
		p.picks = [idOf(pick)];
		p.eggs = [idOf(egg)];
		p.overrides = [{ id: idOf(moved), level: 3, reason: 'players know it' }];
	});
	await inFolder(without(files, `rarity/${PROMPT}.json`), (dir) => {
		const out = levelsList(dir, PROMPT);
		assert.equal(out.ok, true);
		assert.equal(out.lines.length, 8);
		out.lines.slice(0, 7).forEach((line, i) => {
			assert.match(line, new RegExp(`^level ${i + 1} \\(\\d+\\):`));
		});
		assert.ok(out.lines.slice(0, 7).join('\n').includes(`${pick} (pick)`));
		assert.ok(out.lines[2]?.includes(`${moved} (moved from 4)`));
		assert.ok(out.lines[4]?.includes(egg));
		assert.equal(out.lines[7], `eggs: ${egg} (from level 5)`);
		assert.equal(read(dir, `rarity/${PROMPT}.json`), null);
	});
	await inFolder(files, (dir) => {
		const before = read(dir, `rarity/${PROMPT}.json`);
		levelsList(dir, PROMPT);
		assert.equal(read(dir, `rarity/${PROMPT}.json`), before);
	});
});

test('levels --list writes an empty level as its count and nothing more, and says none for no eggs', async () => {
	const files = edit(
		readyFiles({ answers: 12 }),
		`prompts/hard/${PROMPT}.json`,
		(p) => {
			p.eggs = [];
		},
	);
	await inFolder(files, (dir) => {
		const out = levelsList(dir, PROMPT);
		assert.equal(out.lines[6], 'level 7 (0):');
		assert.equal(out.lines[7], 'eggs: none');
	});
});

test('levels --list refuses what levels refuses, in the same words', async () => {
	await inFolder(draft(), (dir) => {
		assert.deepEqual(levelsList(dir, PROMPT), levels(dir, PROMPT));
		assert.deepEqual(levelsList(dir, 'nonesuch'), {
			lines: ['no such prompt: nonesuch'],
			ok: false,
		});
	});
});

test('levels.ts reads --list, and any other extra argument is usage', () => {
	const run = (...args: string[]) =>
		spawnSync(process.execPath, ['tools/content/levels.ts', ...args], {
			encoding: 'utf8',
		});
	for (const args of [
		[],
		['h-x', 'extra'],
		['h-x', '--list', 'extra'],
		['--list'],
		['h-x', '--try'],
		['h-x', '--try', 'nonesuch'],
		['h-x', '--try', 'crowd', 'extra'],
	]) {
		const done = run(...args);
		assert.equal(done.status, 1, args.join(' '));
		assert.ok(
			done.stderr.startsWith(
				'usage: node tools/content/levels.ts <prompt> [--list | --try <signal>]',
			),
			args.join(' '),
		);
	}
});

const TABLES_HTML = `<p>text</p>
<table class="wikitable"><caption>Keywords<sup class="reference">[1]</sup></caption>
<tr><th>Word</th><th>Meaning</th></tr>
<tr><td>and</td><td>logical &amp; operator<br>one&nbsp;two</td></tr>
<tr><td> </td><td><style>.x{}</style></td></tr>
<tr><td>if</td><td>a &lt;test&gt; &quot;q&quot; &#39;s&#39; &#x41;&#66; <b>bold</b><sup class="reference"><a href="#r">[2]</a></sup></td></tr>
</table>
<table class="navbox"><tr><td>nav</td></tr></table>
<table class="infobox vevent"><tr><td>info</td></tr></table>
<table><tr><td>outer <table><tr><td>inner</td></tr></table> tail</td><td>x</td></tr></table>`;

test('tablesOf reads tables, their captions and rows, and leaves out navigation boxes', () => {
	assert.deepEqual(tablesOf(TABLES_HTML), [
		{
			caption: 'Keywords',
			rows: [
				['Word', 'Meaning'],
				['and', 'logical & operator one two'],
				['if', 'a <test> "q" \'s\' AB bold'],
			],
		},
		{ caption: '', rows: [['outer inner tail', 'x']] },
	]);
	assert.deepEqual(tablesOf('<p>none</p>'), []);
});

const tablesReply = (html: string): string =>
	JSON.stringify({ parse: { title: 'Page', pageid: 1, text: html } });

const tablesHttp = () =>
	answering((url) =>
		url === tablesUrl('Page')
			? tablesReply(TABLES_HTML)
			: url === tablesUrl('Bare')
				? tablesReply('<p>no tables</p>')
				: url === tablesUrl('Nope')
					? JSON.stringify({ error: { code: 'missingtitle', info: 'x' } })
					: null,
	);

test('fetch tables prints each table with its heading and rows, and filters by terms', async () => {
	const all = await fetchCommand(tablesHttp().http, 'tables', ['Page']);
	assert.deepEqual(all, {
		out: [
			'table 1 of 2: Keywords (3 rows)',
			'  Word | Meaning',
			'  and | logical & operator one two',
			'  if | a <test> "q" \'s\' AB bold',
			'table 2 of 2 (1 rows)',
			'  outer inner tail | x',
		].join('\n'),
		error: null,
	});
	const some = await fetchCommand(tablesHttp().http, 'tables', [
		'Page',
		'AND',
		'Operator',
	]);
	assert.deepEqual(some, {
		out: [
			'table 1 of 2: Keywords (3 rows)',
			'  Word | Meaning',
			'  and | logical & operator one two',
		].join('\n'),
		error: null,
	});
	const none = await fetchCommand(tablesHttp().http, 'tables', [
		'Page',
		'zzz',
		'qq',
	]);
	assert.deepEqual(none, {
		out: null,
		error: 'no row with zzz qq in the tables of "Page"',
	});
});

test('fetch tables says when an article has no table, or does not exist, and asks nothing else', async () => {
	const fake = tablesHttp();
	assert.deepEqual(await fetchCommand(fake.http, 'tables', ['Bare']), {
		out: null,
		error: 'no tables in "Bare"',
	});
	assert.deepEqual(await fetchCommand(fake.http, 'tables', ['Nope']), {
		out: null,
		error: noArticle('Nope'),
	});
	assert.deepEqual(fake.asked, [tablesUrl('Bare'), tablesUrl('Nope')]);
	assert.equal(await fetchCommand(fake.http, 'tables', []), undefined);
	assert.ok(fetchUsage().includes('tables "<title>" [term…]'));
	assert.equal(
		fetchUsage().findIndex((l) => l.startsWith('tables ')),
		fetchUsage().findIndex((l) => l.startsWith('text ')) + 1,
	);
});

test('the tables request is the parse API for one page, redirects followed', () => {
	assert.equal(
		tablesUrl('Python syntax and semantics'),
		'https://en.wikipedia.org/w/api.php?action=parse&format=json&formatversion=2&prop=text&redirects=1&page=Python%20syntax%20and%20semantics',
	);
});

test("egg candidates are chosen by the shortest of an answer's names, the same measure the egg rule uses", async () => {
	const rows = JSON.parse(readyFiles()[`rarity/${PROMPT}.json`] ?? '')
		.answers as { id: string; auto: number }[];
	const [short, long, plain] = rows
		.filter((r) => r.auto >= 5 && r.auto <= 7)
		.map((r) => r.id);
	assert.ok(short && long && plain);
	const names: Record<string, [string, string[]]> = {
		[short]: ['506 Variant Also Negotiates Words', ['506']],
		[long]: ['A label over twenty chars', ['Another long alternate name']],
		[plain]: ['Short label', []],
	};
	const typeable = new Map<string, boolean>();
	for (const id of [short, long, plain]) {
		const files = without(
			edit(
				edit(readyFiles(), 'sets/sorts.json', (set) => {
					for (const [other, [label, aliases]] of Object.entries(names)) {
						const e = set.entities.find((x: { id: string }) => x.id === other);
						e.label = label;
						e.aliases = aliases;
					}
				}),
				`prompts/hard/${PROMPT}.json`,
				(p) => {
					p.eggs = [id];
				},
			),
			`rarity/${PROMPT}.json`,
		);
		await inFolder(files, (dir) => {
			const out = levels(dir, PROMPT);
			const listed = candidatesOf(out).some((c) =>
				c.startsWith(`${names[id]?.[0]} (`),
			);
			const refused = checkContent(dir).some((p) =>
				p.message.startsWith(`${id} cannot be typed in 20 characters`),
			);
			assert.equal(listed, !refused, id);
			typeable.set(id, listed);
		});
	}
	assert.deepEqual(
		[...typeable],
		[
			[short, true],
			[long, false],
			[plain, true],
		],
	);
});

const LISTS_HTML = `<h2>Examples<span class="mw-editsection"><span class="mw-editsection-bracket">[</span><a href="#">edit</a><span class="mw-editsection-bracket">]</span></span></h2>
<ul><li>GNU<sup class="reference">[1]</sup> is "GNU's Not Unix"
<ul><li>nested one</li><li> </li></ul></li><li>PHP: Hypertext Preprocessor</li><li>&nbsp;</li></ul>
<h3>Terms</h3>
<dl><dt>term</dt><dd>its meaning</dd></dl>
<ol><li>first</li></ol>
<div class="navbox"><ul><li>nav item</li></ul></div>
<div class="reflist"><ol><li>reference item</li></ol></div>
<table><tr><td><ul><li>in a table</li></ul></td></tr></table>
<ul></ul>`;

test('listsOf reads each outer list under its heading, flattened in order, without leaving out text it should keep', () => {
	assert.deepEqual(listsOf(LISTS_HTML), [
		{
			heading: 'Examples',
			items: [
				'GNU is "GNU\'s Not Unix"',
				'nested one',
				'PHP: Hypertext Preprocessor',
			],
		},
		{ heading: 'Terms', items: ['term', 'its meaning'] },
		{ heading: 'Terms', items: ['first'] },
	]);
	assert.deepEqual(listsOf('<ul><li>alone</li></ul>'), [
		{ heading: '', items: ['alone'] },
	]);
});

const BOXED = `<table class="infobox vevent"><tr><th colspan="2">CLU</th></tr>
<tr><td colspan="2"><img src="x.png"></td></tr>
<tr><th>First appeared</th><td>1975<sup class="reference">[1]</sup></td></tr>
<tr><th>Designed by</th><td>Barbara Liskov</td></tr></table>
<table class="wikitable"><tr><td>keep</td><td>row</td></tr></table>`;

test('infoboxOf gives the rows of the first infobox, and tablesOf still leaves it out', () => {
	assert.deepEqual(infoboxOf(BOXED), [
		'CLU',
		'First appeared | 1975',
		'Designed by | Barbara Liskov',
	]);
	assert.equal(
		infoboxOf('<table class="wikitable"><tr><td>x</td></tr></table>'),
		null,
	);
	assert.deepEqual(tablesOf(BOXED), [{ caption: '', rows: [['keep', 'row']] }]);
});

const PAGE = `<h2>Examples</h2><ul><li>GNU is a recursive acronym</li><li>PHP</li></ul>${BOXED}`;

const pagesHttp = () =>
	answering((url) =>
		url === tablesUrl('Page')
			? tablesReply(PAGE)
			: url === articleUrl('Page')
				? JSON.stringify({
						query: {
							pages: [
								{
									title: 'Page',
									extract:
										'Opening about recursion.\n\n== Examples ==\nText on acronym.',
								},
							],
						},
					})
				: url === tablesUrl('Bare')
					? tablesReply('<p>none</p>')
					: url === tablesUrl('Nope')
						? JSON.stringify({ error: { code: 'missingtitle' } })
						: null,
	);

test('fetch lists prints each list with its heading, filters by terms, and says what is missing', async () => {
	const { http } = pagesHttp();
	assert.deepEqual(await fetchCommand(http, 'lists', ['Page']), {
		out: [
			'list 1 of 1 under "Examples" (2 items)',
			'  - GNU is a recursive acronym',
			'  - PHP',
		].join('\n'),
		error: null,
	});
	assert.deepEqual(await fetchCommand(http, 'lists', ['Page', 'RECURSIVE']), {
		out: [
			'list 1 of 1 under "Examples" (2 items)',
			'  - GNU is a recursive acronym',
		].join('\n'),
		error: null,
	});
	assert.deepEqual(await fetchCommand(http, 'lists', ['Page', 'zzz', 'q']), {
		out: null,
		error: 'no item with zzz q in the lists of "Page"',
	});
	assert.deepEqual(await fetchCommand(http, 'lists', ['Bare']), {
		out: null,
		error: 'no lists in "Bare"',
	});
	assert.deepEqual(await fetchCommand(http, 'lists', ['Nope']), {
		out: null,
		error: noArticle('Nope'),
	});
	assert.equal(await fetchCommand(http, 'lists', []), undefined);
	assert.equal(
		fetchUsage().findIndex((l) => l.startsWith('lists ')),
		fetchUsage().findIndex((l) => l.startsWith('tables ')) + 1,
	);
});

test('fetch infobox prints its rows, and says when there is none', async () => {
	const { http } = pagesHttp();
	assert.deepEqual(await fetchCommand(http, 'infobox', ['Page']), {
		out: ['CLU', 'First appeared | 1975', 'Designed by | Barbara Liskov'].join(
			'\n',
		),
		error: null,
	});
	assert.deepEqual(await fetchCommand(http, 'infobox', ['Bare']), {
		out: null,
		error: 'no infobox in "Bare"',
	});
	assert.deepEqual(await fetchCommand(http, 'infobox', ['Nope']), {
		out: null,
		error: noArticle('Nope'),
	});
});

test('fetch find also prints list items, table rows and infobox rows that hold every term, and refuses only when all are empty', async () => {
	const { http } = pagesHttp();
	const text = await fetchCommand(http, 'find', ['Page', 'acronym']);
	assert.equal(
		text?.out,
		[
			'[Examples]\nText on acronym.',
			'list under "Examples": GNU is a recursive acronym',
		].join('\n\n'),
	);
	const listOnly = await fetchCommand(http, 'find', ['Page', 'PHP']);
	assert.equal(listOnly?.out, 'list under "Examples": PHP');
	const row = await fetchCommand(http, 'find', ['Page', 'keep', 'row']);
	assert.equal(row?.out, 'table 1: keep | row');
	const box = await fetchCommand(http, 'find', ['Page', 'first', '1975']);
	assert.equal(box?.out, 'infobox: First appeared | 1975');
	assert.deepEqual(await fetchCommand(http, 'find', ['Page', 'zzz']), {
		out: null,
		error:
			'no paragraph, list item, table row or infobox row of "Page" contains all of: zzz (a term matches whole words only)',
	});
});

test('fetch find matches whole words in list items, table rows and the infobox, as in paragraphs', async () => {
	const { http } = pagesHttp();
	for (const terms of [['PH'], ['kee', 'row'], ['first', 'appear']]) {
		assert.deepEqual(
			await fetchCommand(http, 'find', ['Page', ...terms]),
			{
				out: null,
				error: `no paragraph, list item, table row or infobox row of "Page" contains all of: ${terms.join(', ')} (a term matches whole words only)`,
			},
			terms.join(' '),
		);
	}
	const words = await fetchCommand(http, 'find', ['Page', 'first appeared']);
	assert.equal(words?.out, 'infobox: First appeared | 1975');
});

const ESO = (title: string) => tablesUrl(title, 'esolang');

const ESO_PAGE = `<div class="mw-parser-output"><p>HQ9+ is a <b>joke</b> language.<sup class="reference">[1]</sup></p>
<div class="mw-heading mw-heading2"><h2 id="Commands">Commands</h2><span class="mw-editsection"><span>[</span><a>edit</a><span>]</span></span></div>
<ul><li>H prints hello</li><li>Q prints the program<ul><li>a quine</li></ul></li></ul>
<table><tr><th>Cmd</th><th>Does</th></tr><tr><td>9</td><td>beer</td></tr></table>
<pre>H
Q</pre>
<div class="navbox"><ul><li>nav</li></ul></div></div>`;

test('the text of a rendered page has headings, paragraphs, list items, table rows and pre blocks, without what the lists leave out', () => {
	assert.equal(
		textFromPage(ESO_PAGE),
		[
			'HQ9+ is a joke language.',
			'== Commands ==',
			'H prints hello',
			'Q prints the program',
			'a quine',
			'Cmd | Does',
			'9 | beer',
			'H',
			'Q',
		].join('\n'),
	);
});

const esoHttp = () =>
	answering((url) =>
		url === ESO('HQ9+')
			? JSON.stringify({ parse: { title: 'HQ9+', pageid: 1, text: ESO_PAGE } })
			: url === ESO('Nope')
				? JSON.stringify({ error: { code: 'missingtitle' } })
				: url.startsWith(
							'https://esolangs.org/w/api.php?action=query&format=json&formatversion=2&list=categorymembers',
						)
					? JSON.stringify({
							query: {
								categorymembers: [
									{ title: 'Deadfish', ns: 0 },
									{ title: 'Category:Sub', ns: 14 },
								],
							},
						})
					: null,
	);

test('--from esolang reads the second wiki, and anything else is refused or usage', async () => {
	const fake = esoHttp();
	const found = await fetchCommand(fake.http, 'find', [
		'--from',
		'esolang',
		'HQ9+',
		'quine',
	]);
	assert.equal(
		found?.out,
		'[Commands]\na quine\n\nlist under "Commands": a quine',
	);
	assert.ok(
		fake.asked.every((u) => u.startsWith('https://esolangs.org/w/api.php')),
	);
	const article = await fetchCommand(fake.http, 'article', [
		'--from',
		'esolang',
		'HQ9+',
	]);
	assert.equal(String(article?.out).split('\n')[0], 'HQ9+');
	assert.deepEqual(
		await fetchCommand(fake.http, 'article', ['--from', 'esolang', 'Nope']),
		{
			out: null,
			error: 'no article titled "Nope" on the Esolang wiki: check the spelling',
		},
	);
	assert.deepEqual(
		await fetchCommand(fake.http, 'category', [
			'--from',
			'esolang',
			'Languages',
		]),
		{ out: { pages: ['Deadfish'], subcategories: ['Sub'] }, error: null },
	);
	const other = await fetchCommand(fake.http, 'article', [
		'--from',
		'nonsense',
		'X',
	]);
	assert.equal(other?.out, null);
	assert.match(other?.error ?? '', /unknown wiki "nonsense".*en.*esolang/);
	assert.equal(
		await fetchCommand(fake.http, 'find', [
			'HQ9+',
			'quine',
			'--from',
			'esolang',
		]),
		undefined,
	);
	assert.equal(
		await fetchCommand(fake.http, 'find', ['--from', 'esolang']),
		undefined,
	);
	assert.equal(fetchUsage().filter((l) => l.includes('--from')).length, 1);
});

test('requests to the second wiki go to its host, paced apart from the first', async () => {
	const sentAt: [string, number][] = [];
	let clock = 1_000_000;
	const slept: number[] = [];
	const ports: HttpPorts = {
		async send(url, init) {
			sentAt.push([url, clock]);
			assert.deepEqual(Object.keys(init.headers).sort(), [
				'Api-User-Agent',
				'User-Agent',
			]);
			return { status: 200, header: () => null, text: async () => '{}' };
		},
		sleep: async (ms) => {
			slept.push(ms);
			clock += ms;
		},
		now: () => clock,
		read: () => null,
		write: () => {},
	};
	const http = createHttp(ports, { cacheDir: 'unused', gapMs: 1000 });
	await articleText(http, 'A');
	await articleText(http, 'B', 'esolang');
	await articleText(http, 'C', 'esolang');
	assert.deepEqual(slept, [1000]);
	assert.deepEqual(
		sentAt.map(([u]) => new URL(u).host),
		['en.wikipedia.org', 'esolangs.org', 'esolangs.org'],
	);
	await categoryMembers(http, 'Languages', 'esolang');
	assert.ok(sentAt.at(-1)?.[0].startsWith('https://esolangs.org/w/api.php?'));
});

function esolangFiles(
	over: (e: Record<string, unknown>) => void,
): Record<string, string> {
	return edit(readyFiles(), 'sets/sorts.json', (s) => {
		const e = s.entities[1];
		e.wikidata = null;
		e.sources = ['wikidata', 'esolang'];
		over(e);
	});
}

test('review reads an esolang page for an entity, flags a copy or a missing page, and says there is no item to compare', async () => {
	const page = (text: string) =>
		JSON.stringify({
			parse: { title: 'HQ9+', pageid: 1, text: `<p>${text}</p>` },
		});
	const run = async (
		over: (e: Record<string, unknown>) => void,
		html: string | null,
	) => {
		const { http, asked } = answering((url) =>
			url === ESO('HQ9+')
				? html
				: url === ESO('Gone')
					? JSON.stringify({ error: { code: 'missingtitle' } })
					: reviewSources(url),
		);
		const out = await inFolder(esolangFiles(over), (dir) =>
			review(dir, 'sorts', http),
		);
		return { out, asked };
	};
	const clean = await run((e) => {
		e.lookup = { esolang: 'HQ9+' };
		e.link = 'https://esolangs.org/wiki/HQ9%2B';
	}, page('A joke language with four commands and nothing else.'));
	assert.ok(
		clean.out.lines.includes(
			'  esolang page "HQ9+": no Wikidata item to compare',
		),
	);
	assert.ok(
		!clean.out.lines.some((l) => l.includes('COPIED') && l.includes('sort-b')),
	);
	assert.ok(clean.asked.includes(ESO('HQ9+')));
	const copied = await run((e) => {
		e.link = 'https://esolangs.org/wiki/HQ9+';
		e.explain = {
			standard: 'Says this sentence stands in for the opening paragraph of it',
		};
	}, page(
		'This sentence stands in for the opening paragraph of the page in tests.',
	));
	assert.ok(
		copied.out.lines.some((l) =>
			l.startsWith('  COPIED (standard): this sentence stands in'),
		),
	);
	assert.equal(copied.out.ok, false);
	const missing = await run((e) => {
		e.lookup = { esolang: 'Gone' };
	}, null);
	assert.ok(
		missing.out.lines.some(
			(l) => l.startsWith('  LINK MISSING: ') && l.includes('"Gone"'),
		),
	);
	assert.equal(missing.out.ok, false);
});

const esoPage = (text: string) =>
	JSON.stringify({
		parse: { title: 'HQ9+', pageid: 1, text: `<p>${text}</p>` },
	});
const COPY_LINE =
	'Says this sentence stands in for the opening paragraph of it';

const blockOf = (lines: string[], id: string): string[] => {
	const at = lines.findIndex((l) => l.startsWith(`${id}: `));
	const rest = lines.slice(at + 1);
	const end = rest.findIndex((l) => /^\S/.test(l));
	return rest.slice(0, end < 0 ? rest.length : end);
};

async function reviewBoth(
	over: (e: Record<string, unknown>) => void,
	esolang: string,
	english: string | null = STAND_IN,
) {
	const { http } = answering((url) =>
		url === ESO('HQ9+')
			? esolang
			: url === articleUrl('Quicksort')
				? english === null
					? articleMissing('Quicksort')
					: articleReply('Quicksort', english, 'Q486598')
				: sources(url),
	);
	return inFolder(
		edit(readyFiles(), 'sets/sorts.json', (s) => {
			const e = s.entities[1];
			e.wikidata = 'Q486598';
			e.sources = ['wikidata', 'esolang'];
			e.lookup = { wiki: 'Quicksort', esolang: 'HQ9+' };
			over(e);
		}),
		(dir) => review(dir, 'sorts', http),
	);
}

test('review reads both pages for an entity that names an English article and an Esolang page', async () => {
	const clean = await reviewBoth(
		() => {},
		esoPage('A joke language with four commands.'),
	);
	const mine = blockOf(clean.lines, 'sort-b');
	assert.equal(mine.filter((l) => l.startsWith('  extract: ')).length, 2);
	assert.ok(
		!mine.some((l) => /ITEM DIFFERS|COPIED|MISSING/.test(l)),
		mine.join('\n'),
	);
	const english = await reviewBoth((e) => {
		e.explain = { standard: COPY_LINE };
	}, esoPage('A joke language with four commands.'));
	assert.ok(
		blockOf(english.lines, 'sort-b').some((l) =>
			l.startsWith('  COPIED (standard)'),
		),
	);
	const eso = await reviewBoth(
		(e) => {
			e.explain = { standard: COPY_LINE };
		},
		esoPage('This sentence stands in for the opening paragraph of the page.'),
		'An unrelated article text about pivots.',
	);
	assert.ok(
		blockOf(eso.lines, 'sort-b').some((l) =>
			l.startsWith('  COPIED (standard)'),
		),
	);
	const missing = await reviewBoth(
		() => {},
		esoPage('Fine page text here.'),
		null,
	);
	assert.ok(
		missing.lines.some((l) =>
			l.startsWith('  LINK MISSING: no article titled "Quicksort"'),
		),
	);
	assert.ok(
		missing.lines.filter((l) => l.startsWith('  extract: ')).length === 1,
	);
	assert.equal(missing.ok, false);
	const differs = await reviewBoth((e) => {
		e.wikidata = 'Q1';
	}, esoPage('Fine page text here.'));
	assert.ok(
		blockOf(differs.lines, 'sort-b').some((l) => l.includes('ITEM DIFFERS')),
	);
});

test('review says an Esolang-only page has no item to compare, or that the entity item is not compared', async () => {
	for (const [wikidata, line] of [
		[null, '  esolang page "HQ9+": no Wikidata item to compare'],
		['Q42', '  esolang page "HQ9+": its item is not compared'],
	] as const) {
		const { http } = answering((url) =>
			url === ESO('HQ9+') ? esoPage('Fine page text here.') : sources(url),
		);
		const out = await inFolder(
			edit(readyFiles(), 'sets/sorts.json', (s) => {
				const e = s.entities[1];
				e.wikidata = wikidata;
				e.sources = ['wikidata', 'esolang'];
				e.lookup = { esolang: 'HQ9+' };
			}),
			(dir) => review(dir, 'sorts', http),
		);
		assert.ok(
			blockOf(out.lines, 'sort-b').includes(line),
			out.lines.join('\n'),
		);
	}
});

test('--from en is the plain way to say the default', async () => {
	const fake = answering((url) =>
		url === tablesUrl('Page') ? tablesReply(TABLES_HTML) : null,
	);
	const done = await fetchCommand(fake.http, 'tables', [
		'--from',
		'en',
		'Page',
	]);
	assert.equal(done?.error, null);
	assert.ok(fake.asked[0]?.startsWith('https://en.wikipedia.org/'));
});

const PANEL_ONLY = [
	{ id: 'sort-b', reason: 'Its article is about a whole family of sorts' },
	{ id: 'sort-c', reason: 'Its article covers a much bigger subject' },
];

const withPanelOnly = () =>
	edit(readyFiles(), `prompts/hard/${PROMPT}.json`, (p) => {
		p.panelOnly = PANEL_ONLY;
	});

test('levels prints the panel-alone line after the tied lines and before the level 7 line, and not for a prompt without the field', async () => {
	await inFolder(withPanelOnly(), (dir) => {
		const out = levels(dir, PROMPT);
		assert.equal(out.ok, true);
		const line = 'ranked on the panel alone (2): sort-b, sort-c';
		const at = out.lines.indexOf(line);
		assert.ok(at >= 0, out.lines.join('\n'));
		const tied = out.lines.flatMap((l, i) =>
			l.startsWith('tied on level') ? [i] : [],
		);
		assert.ok(tied.every((i) => i < at));
		const last = out.lines.findIndex((l) =>
			l.startsWith('no answer on level 7'),
		);
		if (last >= 0) assert.ok(at < last);
		assert.ok(at < out.lines.findIndex((l) => l.startsWith('egg candidates')));
		const row = JSON.parse(read(dir, `rarity/${PROMPT}.json`) ?? 'null');
		const rowB = row.answers.find((r: { id: string }) => r.id === 'sort-b');
		assert.deepEqual(Object.keys(rowB.signals), ['panel']);
	});
	await inFolder(readyFiles(), (dir) => {
		const out = levels(dir, PROMPT);
		assert.ok(
			!out.lines.some((l) => l.startsWith('ranked on the panel alone')),
		);
	});
});

test('levels --list prints the panel-alone line after its level lines, and not for a prompt without the field', async () => {
	await inFolder(withPanelOnly(), (dir) => {
		const out = levelsList(dir, PROMPT);
		assert.equal(out.ok, true);
		const line = 'ranked on the panel alone (2): sort-b, sort-c';
		assert.equal(out.lines[7], line);
		assert.equal(out.lines.length, 9);
		assert.match(out.lines[8] ?? '', /^eggs: /);
	});
	await inFolder(readyFiles(), (dir) => {
		const out = levelsList(dir, PROMPT);
		assert.ok(
			!out.lines.some((l) => l.startsWith('ranked on the panel alone')),
		);
	});
});

test('mark writes the plain mark and one for each prompt that shows the answer', async () => {
	const tree = shapeTree(readFiles(sharedFiles()).raw).tree;
	const entities = tree.sets.flatMap((s) => s.entities);
	const quick = entities.find((e) => e.id === 'quicksort');
	const other = entities.find((e) => e.id === sampleEntity(900).id);
	assert.ok(quick && other);
	await inFolder(without(sharedFiles(), 'checked/shared.json'), (dir) => {
		const out = mark(dir, 'shared', ['quicksort', other.id], TODAY);
		assert.equal(out.ok, true);
		assert.deepEqual(
			JSON.parse(read(dir, 'checked/shared.json') ?? '').checked,
			{
				quicksort: fingerprint(quick),
				'quicksort@h-shared': fingerprint(quick, {
					label: SHOWN_LABEL,
					line: SHOWN_LINE,
				}),
				[other.id]: fingerprint(other),
			},
		);
	});
	await inFolder(without(sharedFiles(), 'checked/shared.json'), (dir) => {
		assert.equal(mark(dir, 'shared', ['--all'], TODAY).ok, true);
		const file = JSON.parse(read(dir, 'checked/shared.json') ?? '');
		assert.equal(Object.keys(file.checked).length, 41);
		assert.ok(checkContent(dir).every((p) => !/fact check/.test(p.message)));
	});
	await inFolder(without(sharedFiles(), 'checked/sorts.json'), (dir) => {
		mark(dir, 'sorts', ['quicksort'], TODAY);
		assert.deepEqual(
			Object.keys(JSON.parse(read(dir, 'checked/sorts.json') ?? '').checked),
			['quicksort'],
		);
	});
});

test('check --only a set shows a problem in the file of a prompt on that set, as naming the prompt does', async () => {
	const broken = edit(readyFiles(), `prompts/hard/${PROMPT}.json`, (p) => {
		p.invalid = p.invalid.slice(0, 1);
	});
	await inFolder(broken, (dir) => {
		const named = checkCommand(dir, [PROMPT]);
		assert.equal(named.ok, false);
		const line = named.lines.find((l) =>
			l.startsWith(`prompts/hard/${PROMPT}.json: `),
		);
		assert.ok(line !== undefined, named.lines.join('\n'));
		const byset = checkCommand(dir, ['sorts']);
		assert.equal(byset.ok, false);
		assert.ok(byset.lines.includes(line), byset.lines.join('\n'));
		assert.equal(
			byset.lines.at(-1),
			`content: ${byset.lines.length - 1} problems for sorts`,
		);
	});
});

test('check --only a set also runs the rules of a prompt that shows one of its entities', async () => {
	const files = sharedFiles();
	await inFolder(files, (dir) => {
		assert.deepEqual(checkCommand(dir, ['sorts']), {
			lines: ['content ok for sorts'],
			ok: true,
		});
	});
	const changed = edit(files, 'sets/sorts.json', (s) => {
		s.entities[0].link = 'https://en.wikipedia.org/wiki/Quick_sort';
	});
	await inFolder(changed, (dir) => {
		const out = checkCommand(dir, ['sorts']);
		assert.equal(out.ok, false);
		assert.ok(
			out.lines.includes(
				'prompts/hard/h-shared.json: quicksort@h-shared: quicksort as shown on h-shared changed after its fact check',
			),
			out.lines.join('\n'),
		);
		assert.ok(
			out.lines.includes(
				'prompts/hard/h-shared.json: quicksort: quicksort changed after its fact check',
			),
			out.lines.join('\n'),
		);
	});
	await inFolder(withSpare(files), (dir) => {
		const out = checkCommand(dir, ['sorts']);
		assert.equal(out.ok, true);
		assert.match(out.lines.join(), /other prompts not checked/);
	});
});

test("check --only a set does not reach another author's draft prompt that shows its entity", async () => {
	const files = edit(sharedFiles(), 'prompts/hard/h-shared.json', (p) => {
		p.shown.quicksort.line = 'too short';
	});
	const draft = edit(files, 'prompts/hard/h-shared.json', (p) => {
		p.status = 'draft';
	});
	await inFolder(draft, (dir) => {
		const out = checkCommand(dir, ['sorts']);
		assert.equal(out.ok, true, out.lines.join('\n'));
		assert.ok(!out.lines.join('\n').includes('h-shared'), out.lines.join('\n'));
	});
	await inFolder(files, (dir) => {
		const out = checkCommand(dir, ['sorts']);
		assert.equal(out.ok, false);
		assert.ok(
			out.lines.some((l) =>
				l.startsWith('prompts/hard/h-shared.json: shown.quicksort.line'),
			),
			out.lines.join('\n'),
		);
	});
});

test('levels --list and the egg candidates print an answer under the label the prompt shows it by', async () => {
	await inFolder(sharedFiles(), (dir) => {
		const shown = levelsList(dir, 'h-shared').lines.join('\n');
		assert.ok(shown.includes(SHOWN_LABEL), shown);
		assert.ok(!shown.includes('Quicksort'), shown);
		assert.match(shown, new RegExp(`eggs: ${SHOWN_LABEL} \\(from level`));
		const owner = levelsList(dir, PROMPT).lines.join('\n');
		assert.ok(owner.includes('Quicksort'), owner);
		assert.ok(!owner.includes(SHOWN_LABEL), owner);
		const table = levels(dir, 'h-shared').lines.join('\n');
		assert.ok(!table.includes('Quicksort'), table);
	});
});

const PANEL = `panel/${PROMPT}.json`;
const ROOM = (id: string) => `${id} is rated but is not an answer`;

function without1(files: Record<string, string>, id: string) {
	return edit(files, 'sets/sorts.json', (s) => {
		s.entities = s.entities.filter((e: { id: string }) => e.id !== id);
	});
}

function withMore(files: Record<string, string>, count: number) {
	const added = Array.from({ length: count }, (_, k) => sampleEntity(60 + k));
	return {
		files: edit(files, 'sets/sorts.json', (s) => {
			s.entities.push(...added);
		}),
		ids: added.map((e) => e.id),
	};
}

const problemsOf = (dir: string) => checkContent(dir).map((p) => p.message);

function topUpReply(ids: string[], over: Record<string, unknown> = {}) {
	return `ok\n${JSON.stringify({
		familiarity: Object.fromEntries(ids.map((id) => [id, 1])),
		head: [],
		...over,
	})}`;
}

test('drop removes what a removed answer left behind in every run', async () => {
	const ids = memberIds();
	const gone = ids[10] ?? '';
	const files = edit(without1(readyFiles(), gone), PANEL, (p) => {
		for (const r of p.runs) r.picks = [gone, ids[5]];
	});
	await inFolder(files, (dir) => {
		assert.ok(problemsOf(dir).includes(`run 1: ${ROOM(gone)}`));
		const out = panelDrop(dir, PROMPT);
		assert.deepEqual(out, {
			lines: [`dropped ${gone} from 5 runs of ${PANEL}`],
			ok: true,
		});
		const file = JSON.parse(read(dir, PANEL) ?? '');
		for (const r of file.runs) {
			assert.equal(Object.hasOwn(r.familiarity, gone), false);
			assert.deepEqual(r.picks, [ids[5]]);
		}
		assert.ok(!problemsOf(dir).some((m) => m.includes('is rated but is not')));
		assert.deepEqual(panelDrop(dir, PROMPT), {
			lines: ['nothing to drop'],
			ok: true,
		});
	});
});

test('drop refuses an answer the crowd named and changes nothing', async () => {
	const gone = memberIds()[0] ?? '';
	await inFolder(without1(readyFiles(), gone), (dir) => {
		const before = read(dir, PANEL);
		const out = panelDrop(dir, PROMPT);
		assert.equal(out.ok, false);
		assert.equal(
			out.lines[0],
			`run 1: the crowd gives ${gone} 50 of 100: an answer the crowd named cannot be dropped; run the panel again`,
		);
		assert.equal(read(dir, PANEL), before);
	});
});

test('drop with nothing to remove says so and writes nothing', async () => {
	await inFolder(readyFiles(), (dir) => {
		const before = read(dir, PANEL);
		assert.deepEqual(panelDrop(dir, PROMPT), {
			lines: ['nothing to drop'],
			ok: true,
		});
		assert.equal(read(dir, PANEL), before);
	});
});

test('a top-up brief is refused when nothing is unrated or more than a tenth is', async () => {
	await inFolder(readyFiles(), (dir) => {
		assert.deepEqual(panelBriefOf(dir, PROMPT, 1, true), {
			lines: ['every answer is rated'],
			ok: false,
		});
	});
	await inFolder(withMore(readyFiles(), 5).files, (dir) => {
		assert.deepEqual(panelBriefOf(dir, PROMPT, 1, true), {
			lines: [
				'5 of 45 answers are unrated, more than a tenth: run the panel again',
			],
			ok: false,
		});
	});
});

function unratedIn(files: Record<string, string>, ids: string[]) {
	return edit(files, PANEL, (p) => {
		for (const r of p.runs) for (const id of ids) delete r.familiarity[id];
	});
}

test('a tenth unrated is accepted and one more is refused', async () => {
	const tail = memberIds().slice(-5);
	await inFolder(unratedIn(readyFiles(), tail.slice(1)), (dir) => {
		const out = panelBriefOf(dir, PROMPT, 1, true);
		assert.equal(out.ok, true, out.lines.join('\n'));
	});
	await inFolder(unratedIn(readyFiles(), tail), (dir) => {
		assert.deepEqual(panelBriefOf(dir, PROMPT, 1, true), {
			lines: [
				'5 of 40 answers are unrated, more than a tenth: run the panel again',
			],
			ok: false,
		});
	});
});

test('a panel made for another revision is refused by drop and by both top-up commands, and nothing is written', async () => {
	const more = withMore(readyFiles(), 2);
	const files = edit(more.files, PANEL, (p) => {
		p.revision = 2;
	});
	const refusal = {
		lines: ['the panel is for revision 2, not 1: run the panel again'],
		ok: false,
	};
	await inFolder(files, (dir) => {
		const before = everything(dir).map((f) => [f, read(dir, f)]);
		assert.deepEqual(panelDrop(dir, PROMPT), refusal);
		assert.deepEqual(panelBriefOf(dir, PROMPT, 1, true), refusal);
		assert.deepEqual(panelTopUp(dir, PROMPT, 1, topUpReply(more.ids)), refusal);
		assert.deepEqual(
			everything(dir).map((f) => [f, read(dir, f)]),
			before,
		);
	});
});

test('a top-up reply whose head names an answer that was not asked for is refused and writes nothing', async () => {
	const more = withMore(readyFiles(), 2);
	await inFolder(more.files, (dir) => {
		const before = read(dir, PANEL);
		const extra = memberIds()[3] ?? '';
		assert.deepEqual(
			panelTopUp(dir, PROMPT, 1, topUpReply(more.ids, { head: [extra] })),
			{
				lines: [`run 1: "head" names ${extra}, which was not asked for`],
				ok: false,
			},
		);
		assert.equal(read(dir, PANEL), before);
	});
});

test('a top-up brief is the brief of the unrated answers under the run order', async () => {
	const more = withMore(readyFiles(), 2);
	await inFolder(more.files, (dir) => {
		const tree = loadTree(dir).tree;
		const prompt = firstOf(tree.prompts);
		const out = panelBriefOf(dir, PROMPT, 2, true);
		assert.equal(out.ok, true);
		assert.equal(
			out.lines.join('\n'),
			topUpBrief(prompt, membersOf(tree, prompt), more.ids, 2),
		);
	});
});

test('a top-up reply that rates the wrong answers is refused and writes nothing', async () => {
	const more = withMore(readyFiles(), 2);
	await inFolder(more.files, (dir) => {
		const before = read(dir, PANEL);
		const [a = '', b = ''] = more.ids;
		const extra = memberIds()[3] ?? '';
		const over = panelTopUp(dir, PROMPT, 1, topUpReply([a, b, extra]));
		assert.deepEqual(over, {
			lines: [`run 1: ${extra} was not asked for`],
			ok: false,
		});
		const short = panelTopUp(dir, PROMPT, 1, topUpReply([a]));
		assert.deepEqual(short, { lines: [`run 1: ${b} is not rated`], ok: false });
		assert.equal(panelTopUp(dir, PROMPT, 1, 'no object').ok, false);
		assert.equal(
			panelTopUp(
				dir,
				PROMPT,
				1,
				topUpReply([a, b], { familiarity: { [a]: 9, [b]: 1 } }),
			).ok,
			false,
		);
		assert.equal(read(dir, PANEL), before);
	});
});

test('a top-up reply that puts an added answer among the most given needs a whole panel', async () => {
	const more = withMore(readyFiles(), 2);
	await inFolder(more.files, (dir) => {
		const before = read(dir, PANEL);
		const [a = '', b = ''] = more.ids;
		const out = panelTopUp(dir, PROMPT, 4, topUpReply([a, b], { head: [b] }));
		assert.deepEqual(out, {
			lines: [
				`run 4: ${b} would be among the most given: an added answer of that kind needs a whole panel (raise the prompt's revision and run it again)`,
			],
			ok: false,
		});
		assert.equal(read(dir, PANEL), before);
	});
});

test('a good top-up merges the ratings into the run and leaves the rest as it was', async () => {
	const ids = memberIds();
	const more = withMore(readyFiles(), 2);
	const files = edit(more.files, PANEL, (p) => {
		for (const r of p.runs) r.picks = [ids[4 + r.run], ids[9 + r.run]];
	});
	await inFolder(files, (dir) => {
		const before = JSON.parse(read(dir, PANEL) ?? '');
		assert.ok(
			before.runs.every((r: { picks: string[] }) => r.picks.length === 2),
		);
		assert.ok(problemsOf(dir).includes(`run 1: ${more.ids[0]} is not rated`));
		for (const run of [1, 2, 3, 4, 5]) {
			const out = panelTopUp(dir, PROMPT, run, topUpReply(more.ids));
			assert.deepEqual(out, {
				lines: [`added 2 ratings to run ${run} of ${PANEL}`],
				ok: true,
			});
		}
		const after = JSON.parse(read(dir, PANEL) ?? '');
		for (const [i, r] of after.runs.entries()) {
			const was = before.runs[i];
			assert.equal(r.seed, was.seed);
			assert.deepEqual(r.crowd, was.crowd);
			assert.deepEqual(r.picks, was.picks);
			assert.deepEqual(r.familiarity, {
				...was.familiarity,
				...Object.fromEntries(more.ids.map((id) => [id, 1])),
			});
		}
		assert.ok(!problemsOf(dir).some((m) => m.includes('is not rated')));
		const text = read(dir, PANEL) ?? '';
		assert.equal(text, standard(JSON.parse(text)));
		assert.deepEqual(panelBriefOf(dir, PROMPT, 1, true).lines, [
			'every answer is rated',
		]);
	});
});

function crowdFiles(): Record<string, string> {
	const typed = [
		...Array(120).fill('Sort AN'),
		...Array(80).fill('Sort AM'),
		...Array(60).fill('Sort Z'),
		...Array(40).fill('Sort A'),
	];
	return edit(readyFiles(), `sim/${PROMPT}.json`, (s) => {
		s.inputs = typed;
		s.reviewed = {};
	});
}

function smallCrowdFiles(): Record<string, string> {
	const typed = [
		...Array(60).fill('Sort D'),
		...Array(30).fill('Sort C'),
		...Array(10).fill('Quicksort'),
	];
	const files = edit(readyFiles({ answers: 5 }), `sim/${PROMPT}.json`, (s) => {
		s.inputs = typed;
		s.reviewed = {};
	});
	return edit(files, `prompts/hard/${PROMPT}.json`, (p) => {
		p.overrides = [{ id: 'sort-c', level: 4, reason: 'players know it' }];
	});
}

test('levels --try crowd prints what would change, by hand or not, and writes nothing', async () => {
	await inFolder(smallCrowdFiles(), (dir) => {
		const names = everything(dir);
		const out = levelsTry(dir, PROMPT, 'crowd');
		assert.deepEqual(out, {
			lines: [
				'with crowd: 1 answers change level',
				'Sort D: 3 \u2192 2',
				'Sort C: moved by hand to 4; the formula gave 2, with crowd it gives 3',
			],
			ok: true,
		});
		assert.deepEqual(everything(dir), names);
	});
});

test('levels --try crowd says so for a prompt that lists crowd, and refuses without a sim file or a prompt', async () => {
	const lists = edit(crowdFiles(), `prompts/hard/${PROMPT}.json`, (p) => {
		p.signals = ['panel', 'views', 'crowd'];
	});
	await inFolder(lists, (dir) => {
		assert.deepEqual(levelsTry(dir, PROMPT, 'crowd'), {
			lines: [`${PROMPT} already lists crowd`],
			ok: true,
		});
	});
	await inFolder(without(crowdFiles(), `sim/${PROMPT}.json`), (dir) => {
		assert.deepEqual(levelsTry(dir, PROMPT, 'crowd'), {
			lines: ['no sim file'],
			ok: false,
		});
	});
	await inFolder(crowdFiles(), (dir) => {
		assert.deepEqual(levelsTry(dir, 'nonesuch', 'crowd'), {
			lines: ['no such prompt: nonesuch'],
			ok: false,
		});
	});
});

test('a prompt that lists crowd has no rating without a sim file, and crowdCounts counts what the game accepts, every answer at level 1', () => {
	const tree = readyTree();
	const prompt = tree.prompts[0] as Prompt;
	const listing = {
		...prompt,
		signals: [...prompt.signals, 'crowd'],
	} as Prompt;
	assert.deepEqual(ratingOf({ ...tree, sims: [] }, listing).problems, [
		'no sim file',
	]);
	const ones = new Map(membersOf(tree, prompt).map((m) => [m.id, 1]));
	const packed = packPrompt(tree, prompt, ones);
	const counts = crowdCounts(packed, {
		prompt: PROMPT,
		inputs: ['Sort B', 'sort b', 'Quicksort', 'idk', 'Sort BC'],
		reviewed: {},
	});
	assert.equal(counts.get('sort-b'), 2);
	assert.equal(counts.get('quicksort'), 1);
	assert.equal(counts.get('sort-c'), 0);
	assert.equal(counts.size, 40);
});

function crowdRating(inputs: string[]) {
	const files = edit(crowdFiles(), `sim/${PROMPT}.json`, (s) => {
		s.inputs = inputs;
	});
	const tree = shapeTree(readFiles(files).raw).tree;
	const prompt = firstOf(tree.prompts);
	return ratingOf(tree, {
		...prompt,
		signals: [...prompt.signals, 'crowd'],
	});
}

test('a sim file of fewer than 300 inputs still rates a prompt that lists crowd', () => {
	const rating = crowdRating(['Sort B', 'Sort B', 'Sort C']);
	assert.deepEqual(rating.problems, []);
	assert.equal(rating.rows.length, 40);
	const crowd = (id: string) =>
		rating.rows.find((r) => r.id === id)?.signals.crowd ?? -1;
	assert.ok(crowd('sort-b') > crowd('sort-c'));
	assert.ok(crowd('sort-c') > crowd('sort-d'));
});

test('a crowd in which no input is accepted gives every answer the same crowd percentile', () => {
	const rating = crowdRating(['nonesuch', 'idk', '', 'zzz']);
	assert.deepEqual(rating.problems, []);
	assert.equal(rating.rows.length, 40);
	assert.deepEqual(
		new Set(rating.rows.map((r) => r.signals.crowd)),
		new Set([0.5]),
	);
});

test('levels says levels 6 and 7 are empty when the rarest answers are tied on level 5', async () => {
	const ids = memberIds().slice(-8);
	const [first] = ids;
	assert.ok(first);
	const files = edit(
		edit(
			without(readyFiles(), `rarity/${PROMPT}.json`),
			'signals/sorts.json',
			(signals) => {
				for (const id of ids)
					signals.entities[id] = { ...signals.entities[first] };
			},
		),
		`panel/${PROMPT}.json`,
		(panel) => {
			for (const run of panel.runs)
				for (const id of ids) run.familiarity[id] = run.familiarity[first];
		},
	);
	await inFolder(files, (dir) => {
		const out = levels(dir, PROMPT);
		assert.equal(out.ok, true, out.lines.join(' | '));
		assert.ok(
			out.lines.includes(
				'no answer on levels 6 and 7: the 8 rarest answers are tied on level 5',
			),
			out.lines.join('\n'),
		);
	});
});
