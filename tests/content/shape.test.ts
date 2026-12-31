import assert from 'node:assert/strict';
import { test } from 'node:test';
import { shapeTree } from '../../tools/content/shape.ts';
import { readFiles, standard } from '../../tools/content/tree.ts';
import type { Tree } from '../../tools/content/types.ts';
import { edit, readyFiles, sampleExtras, sampleFiles } from './sample.ts';

type Change = Parameters<typeof edit>[2];
type Value = Parameters<Change>[0];

const SETS = 'sets/sorts.json';
const PROMPT = 'prompts/hard/h-sorting-algorithm.json';
const SOURCES = 'sources.json';

function shape(files: Record<string, string>) {
	const { raw, problems } = readFiles(files);
	assert.deepEqual(problems, []);
	return shapeTree(raw);
}

function held(tree: Tree, file: string): number {
	if (file === SOURCES) return tree.sources.length;
	if (file.startsWith('sets/')) return tree.sets.length;
	if (file.startsWith('prompts/')) return tree.prompts.length;
	if (file.startsWith('signals/')) return tree.signals.length;
	if (file.startsWith('panel/')) return tree.panels.length;
	if (file.startsWith('rarity/')) return tree.rarity.length;
	if (file.startsWith('sim/')) return tree.sims.length;
	if (file.startsWith('checked/')) return tree.checks.length;
	return tree.days === null ? 0 : 1;
}

function one(
	title: string,
	file: string,
	change: Change,
	at: string,
	message: RegExp,
	extra: Record<string, string> = {},
): void {
	test(title, () => {
		const { tree, problems } = shape(
			edit({ ...sampleFiles(), ...extra }, file, change),
		);
		assert.equal(problems.length, 1, JSON.stringify(problems));
		assert.equal(problems[0]?.file, file);
		assert.equal(problems[0]?.at, at);
		assert.match(problems[0]?.message ?? '', message);
		assert.equal(held(tree, file), 0);
	});
}

const entity0 = (change: (e: Value) => void) => (v: Value) =>
	change(v.entities[0]);
const prompt = (change: (p: Value) => void) => change;

test('the sample tree has no problems and keeps its records', () => {
	const { tree, problems } = shape(sampleFiles());
	assert.deepEqual(problems, []);
	assert.equal(tree.sources.length, 1);
	assert.equal(tree.sets.length, 1);
	assert.equal(tree.sets[0]?.entities.length, 20);
	assert.equal(tree.prompts.length, 1);
	assert.equal(tree.days, null);
});

test('the other kinds of file keep their records when well formed', () => {
	const ids = ['a', 'b', 'c', 'd', 'e', 'f'];
	const files = {
		...sampleFiles(),
		...sampleExtras(),
		'days.json': standard({
			batches: [
				{
					from: '2026-12-19',
					days: [{ id: 'one', standard: ids, hard: ids }],
				},
			],
		}),
	};
	const { tree, problems } = shape(files);
	assert.deepEqual(problems, []);
	assert.deepEqual(
		[
			tree.signals.length,
			tree.panels.length,
			tree.rarity.length,
			tree.sims.length,
			tree.checks.length,
			tree.days === null,
		],
		[1, 1, 1, 1, 1, false],
	);
});

one(
	'entity id with a capital',
	SETS,
	entity0((e) => {
		e.id = 'Quicksort';
	}),
	'entities[0].id',
	/id/,
);
one(
	'entity label with a leading space',
	SETS,
	entity0((e) => {
		e.label = ' Quicksort';
	}),
	'entities[0].label',
	/space/,
);
one(
	'entity label of 61 characters',
	SETS,
	entity0((e) => {
		e.label = 'x'.repeat(61);
	}),
	'entities[0].label',
	/60/,
);
one(
	'entity wikidata without the Q',
	SETS,
	entity0((e) => {
		e.wikidata = '486598';
	}),
	'entities[0].wikidata',
	/Q/,
);
one(
	'alias that is the label',
	SETS,
	entity0((e) => {
		e.aliases = ['quick sort'];
	}),
	'entities[0].aliases[0]',
	/same as the label/,
);
one(
	'two aliases with one key',
	SETS,
	entity0((e) => {
		e.aliases = ['QS', 'q-s'];
	}),
	'entities[0].aliases[1]',
	/repeats/,
);
one(
	'empty explain',
	SETS,
	entity0((e) => {
		e.explain = {};
	}),
	'entities[0].explain',
	/standard or hard/,
);
one(
	'link without https',
	SETS,
	entity0((e) => {
		e.link = 'http://example.org';
	}),
	'entities[0].link',
	/https/,
);
one(
	'year that is not whole',
	SETS,
	entity0((e) => {
		e.facts.year = 1959.5;
	}),
	'entities[0].facts.year',
	/whole/,
);
one(
	'year above 2100',
	SETS,
	entity0((e) => {
		e.facts.year = 2101;
	}),
	'entities[0].facts.year',
	/whole/,
);
for (const year of [-3000, -150, 0, 999, 2100]) {
	test(`facts.year ${year} is accepted`, () => {
		const files = edit(
			sampleFiles(),
			SETS,
			entity0((e) => {
				e.facts.year = year;
			}),
		);
		const { raw, problems } = readFiles(files);
		assert.deepEqual(problems, []);
		assert.deepEqual(shapeTree(raw).problems, []);
	});
}
one(
	'year below -3000',
	SETS,
	entity0((e) => {
		e.facts.year = -3001;
	}),
	'entities[0].facts.year',
	/whole/,
);
one(
	'country in lower case',
	SETS,
	entity0((e) => {
		e.facts.country = 'uk';
	}),
	'entities[0].facts.country',
	/two capital letters/,
);
one(
	'unknown entity key',
	SETS,
	entity0((e) => {
		e.alias = [];
	}),
	'entities[0].alias',
	/unknown key/,
);
one(
	'entity without sources',
	SETS,
	entity0((e) => {
		delete e.sources;
	}),
	'entities[0].sources',
	/missing/,
);
one(
	'two entities with one id',
	SETS,
	(v) => {
		v.entities[1].id = 'quicksort';
	},
	'entities[1].id',
	/repeats/,
);
one(
	'set rule outside the three',
	SETS,
	(v) => {
		v.rule = 'open';
	},
	'rule',
	/registry, list or curated/,
);
one(
	'set id that is not the file name',
	SETS,
	(v) => {
		v.id = 'sorting';
	},
	'id',
	/file name/,
);
one(
	'set date that does not exist',
	SETS,
	(v) => {
		v.asOf = '2026-02-30';
	},
	'asOf',
	/date/,
);
one(
	'also naming an own entity',
	SETS,
	(v) => {
		v.also = ['quicksort'];
	},
	'also[0]',
	/own entity/,
);
one(
	'track of the other round',
	PROMPT,
	prompt((p) => {
		p.track = 'gadgets';
	}),
	'track',
	/hard/,
);
one(
	'round that is not the folder',
	PROMPT,
	prompt((p) => {
		p.round = 'standard';
		p.track = 'how';
		p.signals = ['panel', 'views', 'langs'];
	}),
	'round',
	/folder/,
);
one(
	'text that does not start Name a',
	PROMPT,
	prompt((p) => {
		p.text = 'Sorting algorithms';
	}),
	'text',
	/Name a/,
);
one(
	'text of 85 characters',
	PROMPT,
	prompt((p) => {
		p.text = `Name a ${'x'.repeat(78)}`;
	}),
	'text',
	/84/,
);
one(
	'signals without panel',
	PROMPT,
	prompt((p) => {
		p.signals = ['views'];
	}),
	'signals',
	/panel/,
);
one(
	'four eggs',
	PROMPT,
	prompt((p) => {
		p.eggs = ['a', 'b', 'c', 'd'];
	}),
	'eggs',
	/3/,
);
one(
	'override level 8',
	PROMPT,
	prompt((p) => {
		p.overrides = [{ id: 'quicksort', level: 8, reason: 'x' }];
	}),
	'overrides[0].level',
	/1 to 7/,
);
one(
	'invalid reason of 141 characters',
	PROMPT,
	prompt((p) => {
		p.invalid = [
			{
				id: 'bubble',
				forms: ['bubble'],
				reason: 'x'.repeat(141),
				duringPlay: false,
			},
		];
	}),
	'invalid[0].reason',
	/140/,
);
one(
	'flag that is not country',
	PROMPT,
	prompt((p) => {
		p.flags = ['fast'];
	}),
	'flags[0]',
	/country/,
);
one(
	'revision 0',
	PROMPT,
	prompt((p) => {
		p.revision = 0;
	}),
	'revision',
	/at least 1/,
);
one(
	'source url that is not https',
	SOURCES,
	(v) => {
		v[0].url = 'ftp://x';
	},
	'[0].url',
	/https/,
);

const PANEL = 'panel/h-sorting-algorithm.json';
one(
	'crowd that adds to 99',
	PANEL,
	(v) => {
		v.runs[0].crowd.quicksort = 59;
	},
	'runs[0].crowd',
	/100/,
	sampleExtras(),
);
one(
	'familiarity of 5',
	PANEL,
	(v) => {
		v.runs[0].familiarity.quicksort = 5;
	},
	'runs[0].familiarity.quicksort',
	/0 to 4/,
	sampleExtras(),
);
one(
	'rarity level 9',
	'rarity/h-sorting-algorithm.json',
	(v) => {
		v.answers[0].level = 9;
	},
	'answers[0].level',
	/1 to 8/,
	sampleExtras(),
);
one(
	'checked value that is not 12 hex digits',
	'checked/sorts.json',
	(v) => {
		v.checked.quicksort = 'xyz';
	},
	'checked.quicksort',
	/12/,
	sampleExtras(),
);
one(
	'signals window that is not a month',
	'signals/sorts.json',
	(v) => {
		v.window.from = '2026-13';
	},
	'window.from',
	/month/,
	sampleExtras(),
);

one(
	'entity without facts',
	SETS,
	entity0((e) => {
		delete e.facts;
	}),
	'entities[0].facts',
	/missing/,
);
one(
	'signals file without window',
	'signals/sorts.json',
	(v) => {
		delete v.window;
	},
	'window',
	/missing/,
	sampleExtras(),
);
one(
	'extra keyed by a label',
	PROMPT,
	(p) => {
		p.extra = { Quicksort: ['qs'] };
	},
	'extra.Quicksort',
	/id/,
);
one(
	'signals keyed by a label',
	'signals/sorts.json',
	(v) => {
		v.entities['Sort B'] = v.entities.quicksort;
		delete v.entities.quicksort;
	},
	'entities.Sort B',
	/id/,
	sampleExtras(),
);
one(
	'crowd keyed by a label',
	'panel/h-sorting-algorithm.json',
	(v) => {
		v.runs[0].crowd['Sort B'] = v.runs[0].crowd.blank;
		delete v.runs[0].crowd.blank;
	},
	'runs[0].crowd.Sort B',
	/id/,
	sampleExtras(),
);
one(
	'familiarity keyed by a label',
	'panel/h-sorting-algorithm.json',
	(v) => {
		v.runs[0].familiarity['Sort B'] = 1;
		delete v.runs[0].familiarity.quicksort;
	},
	'runs[0].familiarity.Sort B',
	/id/,
	sampleExtras(),
);
one(
	'checked keyed by a label',
	'checked/sorts.json',
	(v) => {
		v.checked['Sort B'] = v.checked.quicksort;
		delete v.checked.quicksort;
	},
	'checked.Sort B',
	/id/,
	sampleExtras(),
);

test('a day whose standard is a string is one problem', () => {
	const ids = ['a', 'b', 'c', 'd', 'e', 'f'];
	const files = {
		...sampleFiles(),
		'days.json': standard({
			batches: [
				{
					from: '2026-12-19',
					days: [{ id: 'one', standard: ids, hard: ids }],
				},
			],
		}),
	};
	const { tree, problems } = shape(
		edit(files, 'days.json', (v) => {
			v.batches[0].days[0].standard = 'abcdef';
		}),
	);
	assert.deepEqual(
		problems.map((p) => [p.at, p.message]),
		[['batches[0].days[0].standard', 'must be a list']],
	);
	assert.equal(tree.days, null);
});

test('a days file whose first day has five standard ids', () => {
	const ids = ['a', 'b', 'c', 'd', 'e', 'f'];
	const files = {
		...sampleFiles(),
		'days.json': standard({
			batches: [
				{
					from: '2026-12-19',
					days: [{ id: 'one', standard: ids, hard: ids }],
				},
			],
		}),
	};
	const { tree, problems } = shape(
		edit(files, 'days.json', (v) => {
			v.batches[0].days[0].standard.pop();
		}),
	);
	assert.equal(problems.length, 1);
	assert.equal(problems[0]?.at, 'batches[0].days[0].standard');
	assert.match(problems[0]?.message ?? '', /6/);
	assert.equal(tree.days, null);
});

test('batches of days follow one another, and no day id comes twice', () => {
	const ids = ['a', 'b', 'c', 'd', 'e', 'f'];
	const batches = (...of: [string, string][]) =>
		shape({
			...sampleFiles(),
			'days.json': standard({
				batches: of.map(([from, id]) => ({
					from,
					days: [{ id, standard: ids, hard: ids }],
				})),
			}),
		});
	const good = batches(['2026-12-19', 'one'], ['2026-12-20', 'two']);
	assert.deepEqual(good.problems, []);
	assert.equal(good.tree.days?.batches.length, 2);
	for (const [from, id, at, message] of [
		['2026-12-19', 'two', 'batches[1].from', /later/],
		['2026-12-18', 'two', 'batches[1].from', /later/],
		['2026-12-20', 'one', 'batches[1].days[0].id', /repeats/],
	] as const) {
		const { tree, problems } = batches(['2026-12-19', 'one'], [from, id]);
		assert.deepEqual(
			problems.map((p) => p.at),
			[at],
		);
		assert.match(problems[0]?.message ?? '', message);
		assert.equal(tree.days, null);
	}
	assert.equal(batches().problems[0]?.at, 'batches');
});

test('two sources with one id: the second is left out and the first stays', () => {
	const files = edit(sampleFiles(), SOURCES, (v) => {
		v.push({ ...v[0] });
	});
	const { tree, problems } = shape(files);
	assert.equal(problems.length, 1);
	assert.equal(problems[0]?.file, SOURCES);
	assert.equal(problems[0]?.at, '[1].id');
	assert.match(problems[0]?.message ?? '', /repeats/);
	assert.equal(tree.sources.length, 1);
});

test('a faulty source is left out and the others stay', () => {
	const files = edit(sampleFiles(), SOURCES, (v) => {
		v.push({ ...v[0], id: 'other', url: 'ftp://x' });
	});
	const { tree, problems } = shape(files);
	assert.deepEqual(
		problems.map((p) => p.at),
		['[1].url'],
	);
	assert.deepEqual(
		tree.sources.map((s) => s.id),
		['wikidata'],
	);
});

test('a source that is many sites has no address of its own', () => {
	const files = edit(sampleFiles(), SOURCES, (v) => {
		v[0].url = null;
	});
	const { tree, problems } = shape(files);
	assert.deepEqual(problems, []);
	assert.equal(tree.sources[0]?.url, null);
});

test('a fault in a set leaves the prompt alone', () => {
	const { tree } = shape(
		edit(sampleFiles(), SETS, (v) => {
			v.rule = 'open';
		}),
	);
	assert.equal(tree.sets.length, 0);
	assert.equal(tree.prompts.length, 1);
});

test('a rarity row flagged pick? shapes cleanly', () => {
	const { tree, problems } = shape(
		edit(
			{ ...sampleFiles(), ...sampleExtras() },
			'rarity/h-sorting-algorithm.json',
			(v) => {
				v.answers[0].flags = ['pick?'];
			},
		),
	);
	assert.deepEqual(problems, []);
	assert.deepEqual(tree.rarity[0]?.answers[0]?.flags, ['pick?']);
});

one(
	'rarity flag pick without the question mark',
	'rarity/h-sorting-algorithm.json',
	(v) => {
		v.answers[0].flags = ['pick'];
	},
	'answers[0].flags[0]',
	/pick\?/,
	sampleExtras(),
);

test('a prompt may not name a signal that has no weight in its round', () => {
	const file = 'prompts/standard/s-sorting-algorithm.json';
	const { problems } = shape(
		edit(readyFiles({ round: 'standard' }), file, (p) => {
			p.signals = ['panel', 'views', 'langs', 'so'];
		}),
	);
	assert.deepEqual(problems, [
		{
			file,
			at: 'signals[3]',
			message: 'so has no weight in the standard round',
		},
	]);
});

test('a prompt may list crowd among its signals, in either round', () => {
	for (const round of ['hard', 'standard'] as const) {
		const file =
			round === 'hard' ? PROMPT : 'prompts/standard/s-sorting-algorithm.json';
		const { problems } = shape(
			edit(readyFiles({ round }), file, (p) => {
				p.signals = ['panel', 'views', 'crowd'];
			}),
		);
		assert.deepEqual(problems, []);
	}
});

for (const id of ['other', 'blank']) {
	one(
		`an entity with the id ${id}`,
		SETS,
		entity0((e) => {
			e.id = id;
		}),
		'entities[0].id',
		new RegExp(`^${id} is a name the panel uses for its own counts$`),
	);
}

test('a lookup may name an Esolang wiki page, and only as a string', () => {
	const ok = shape(
		edit(readyFiles(), SETS, (s) => {
			s.entities[1].lookup = { esolang: 'Deadfish' };
		}),
	);
	assert.deepEqual(ok.problems, []);
	assert.equal(ok.tree.sets[0]?.entities[1]?.lookup.esolang, 'Deadfish');
	const bad = shape(
		edit(readyFiles(), SETS, (s) => {
			s.entities[1].lookup = { esolang: 3 };
		}),
	);
	assert.ok(bad.problems.some((p) => p.at.includes('lookup.esolang')));
});

test('a prompt shows a shared answer under its own label and line, and a set says why an entity is apart', () => {
	const files = edit(
		edit(sampleFiles(), PROMPT, (p) => {
			p.shown = {
				quicksort: { label: 'Partitioner' },
				'sort-b': {
					line: 'A line of at least forty characters about this sort',
				},
			};
		}),
		SETS,
		(s) => {
			s.apart = {
				quicksort: 'A separate thing from the other item with this Wikidata id',
			};
		},
	);
	const { tree, problems } = shape(files);
	assert.deepEqual(problems, []);
	assert.deepEqual(tree.prompts[0]?.shown, {
		quicksort: { label: 'Partitioner' },
		'sort-b': { line: 'A line of at least forty characters about this sort' },
	});
	assert.deepEqual(tree.sets[0]?.apart, {
		quicksort: 'A separate thing from the other item with this Wikidata id',
	});
	const plain = shape(sampleFiles()).tree;
	assert.deepEqual(plain.prompts[0]?.shown, {});
	assert.deepEqual(plain.sets[0]?.apart, {});
});

one(
	'shown with neither a label nor a line',
	PROMPT,
	prompt((p) => {
		p.shown = { quicksort: {} };
	}),
	'shown.quicksort',
	/needs a label or a line/,
);
one(
	'shown with a label that is not a string',
	PROMPT,
	prompt((p) => {
		p.shown = { quicksort: { label: 3 } };
	}),
	'shown.quicksort.label',
	/1 to 60 characters/,
);
one(
	'shown with a key it does not know',
	PROMPT,
	prompt((p) => {
		p.shown = { quicksort: { label: 'Partitioner', about: 'x' } };
	}),
	'shown.quicksort.about',
	/unknown key/,
);
one(
	'shown that is a list',
	PROMPT,
	prompt((p) => {
		p.shown = [];
	}),
	'shown',
	/object/,
);
one(
	'apart with an id that is not an own entity of the set',
	SETS,
	(s) => {
		s.apart = { nonesuch: 'A separate thing from the other item with this id' };
	},
	'apart.nonesuch',
	/not an own entity of this set/,
);
one(
	'apart with a reason of 10 characters',
	SETS,
	(s) => {
		s.apart = { quicksort: 'ten chars!' };
	},
	'apart.quicksort',
	/20 to 200 characters/,
);
one(
	'apart with a reason of 201 characters',
	SETS,
	(s) => {
		s.apart = { quicksort: 'x'.repeat(201) };
	},
	'apart.quicksort',
	/20 to 200 characters/,
);

one(
	'a mark under an id and a prompt id',
	'checked/sorts.json',
	(c) => {
		c.checked['quicksort@h-sorting-algorithm'] = '0123456789ab';
		c.checked['quicksort@@x'] = '0123456789ab';
	},
	'checked.quicksort@@x',
	/id and a prompt id joined by @/,
	sampleExtras(),
);
