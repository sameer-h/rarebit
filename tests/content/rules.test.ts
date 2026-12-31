import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fingerprint, packPrompt, ratingOf } from '../../tools/content/pack.ts';
import {
	emptyTopOnTie,
	levelProblems,
} from '../../tools/content/rules/levels.ts';
import { nameIndex, shownName } from '../../tools/content/rules/names.ts';
import { panelOnlyProblems } from '../../tools/content/rules/prompts.ts';
import {
	checkTree,
	lineProblems,
	onlyFor,
	simResult,
} from '../../tools/content/rules.ts';
import { shapeTree } from '../../tools/content/shape.ts';
import { type Problem, readFiles } from '../../tools/content/tree.ts';
import type { Tree } from '../../tools/content/types.ts';
import {
	type Doc,
	edit,
	readyFiles,
	readyTree,
	relevel,
	SHOWN_LABEL,
	SHOWN_LINE,
	sampleEntity,
	sharedFiles,
} from './sample.ts';

const HARD = 'prompts/hard/h-sorting-algorithm.json';
const STANDARD = 'prompts/standard/s-sorting-algorithm.json';
const SET = 'sets/sorts.json';

type Files = Record<string, string>;

function treeOf(files: Files): Tree {
	return shapeTree(readFiles(files).raw).tree;
}

function problemsOf(files: Files): Problem[] {
	return checkTree(treeOf(files));
}

function expectProblem(
	files: Files,
	file: string,
	message: RegExp,
	at?: string,
): void {
	const found = problemsOf(files);
	assert.ok(
		found.some(
			(p) =>
				p.file === file &&
				message.test(p.message) &&
				(at === undefined || p.at === at),
		),
		`no problem under ${file}${at === undefined ? '' : ` at ${at}`} matching ${message}; got ${JSON.stringify(found)}`,
	);
}

function idsOnAuto(files: Files, level: number): string[] {
	const rows = treeOf(files).rarity[0]?.answers ?? [];
	return rows.filter((r) => r.auto === level).map((r) => r.id);
}

function overridden(ids: string[], level: number) {
	return ids.map((id) => ({ id, level, reason: 'x' }));
}

test('the ready sample has no problems', () => {
	assert.deepEqual(checkTree(readyTree()), []);
	assert.deepEqual(checkTree(readyTree({ round: 'standard' })), []);
	assert.deepEqual(checkTree(readyTree({ answers: 150 })), []);
});

test('rule 1: an entity in two sets', () => {
	const more = {
		id: 'zz-more',
		title: 'More sorts',
		rule: 'curated',
		scope: 'More sorts.',
		sources: ['wikidata'],
		asOf: '2026-12-18',
		reviewBy: '2027-12-18',
		entities: [],
		also: [],
	};
	const files = edit(
		{ ...readyFiles(), 'sets/zz-more.json': '{}\n' },
		'sets/zz-more.json',
		(s) => {
			Object.assign(s, more);
			s.entities = [JSON.parse(readyFiles()[SET] ?? '').entities[0]];
		},
	);
	expectProblem(files, 'sets/zz-more.json', /quicksort.*two sets/);
});

test('rule 1: an also id that is no entity of another set', () => {
	const files = edit(readyFiles(), SET, (s) => {
		s.also = ['nobody'];
	});
	expectProblem(files, SET, /nobody/);
});

test('rule 1: a source that is not in sources.json', () => {
	const files = edit(readyFiles(), SET, (s) => {
		s.entities[0].sources = ['nowhere'];
	});
	expectProblem(files, SET, /nowhere/);
});

test('rule 2: an id that is not a member', () => {
	const files = edit(readyFiles(), HARD, (p) => {
		p.eggs = ['nobody'];
	});
	expectProblem(files, HARD, /nobody.*not a member/);
});

test('rule 2: an id in two of eggs, picks and overrides', () => {
	const files = edit(readyFiles(), HARD, (p) => {
		p.picks = [p.eggs[0]];
	});
	assert.equal(p0(files).eggs[0], p0(files).picks[0]);
	expectProblem(files, HARD, /both/);
});

function p0(files: Files) {
	const prompt = treeOf(files).prompts[0];
	assert.ok(prompt);
	return prompt;
}

test('rule 2: a known wrong answer that is a member', () => {
	const files = edit(readyFiles(), HARD, (p) => {
		p.invalid[0].id = 'quicksort';
	});
	expectProblem(files, HARD, /quicksort.*member/);
});

test('rule 3: a standard prompt without a help line', () => {
	const files = edit(readyFiles({ round: 'standard' }), STANDARD, (p) => {
		p.help = null;
	});
	expectProblem(files, STANDARD, /help/);
});

test('rule 3: a standard help line must end with a full stop', () => {
	const files = edit(readyFiles({ round: 'standard' }), STANDARD, (p) => {
		p.help = 'Think of the ways a list ends up in order';
	});
	expectProblem(files, STANDARD, /full stop/);
});

test('rule 3: a hard prompt with a help line', () => {
	const files = edit(readyFiles(), HARD, (p) => {
		p.help = 'Think of the ways a list ends up in order';
	});
	expectProblem(files, HARD, /help/);
});

test('rule 4: a standard prompt needs the standard line at each member', () => {
	const files = edit(readyFiles({ round: 'standard' }), SET, (s) => {
		s.entities[3].explain = {
			hard: 'A made-up sort used only by the tests, in its hard line',
		};
	});
	const id = treeOf(files).sets[0]?.entities[3]?.id;
	assert.ok(id);
	expectProblem(files, STANDARD, /standard/, id);
});

test("rule 4: a standard prompt's own line for a member satisfies it", () => {
	const files = edit(readyFiles({ round: 'standard' }), SET, (s) => {
		s.entities[3].explain = {
			hard: 'A made-up sort used only by the tests, in its hard line',
		};
	});
	const id = treeOf(files).sets[0]?.entities[3]?.id;
	assert.ok(id);
	const shown = edit(files, STANDARD, (p) => {
		p.shown = {
			[id]: {
				line: 'A made-up sort used only by the tests, in a line of this prompt',
			},
		};
	});
	const found = problemsOf(shown).filter(
		(p) => p.file === STANDARD && /standard line/.test(p.message),
	);
	assert.deepEqual(found, []);
});

test('no text a player reads has an unbreakable run over 24 characters', () => {
	const run = (word: string) =>
		problemsOf(
			edit(
				edit(readyFiles(), SET, (s) => {
					s.entities[2].label = word;
				}),
				HARD,
				(p) => {
					p.text = `Name a ${word}`;
					p.shown = {
						'sort-f': { line: `${word} is a long one in this list` },
					};
					p.invalid[0].duringPlay = true;
					p.invalid[0].reason = `Not a ${word}, only a test answer`;
				},
			),
		).filter((p) => /no place to break/.test(p.message));
	assert.equal(run('Computing-Tabulating-Recording').length, 0);
	assert.equal(run('Computing-Tabulating-Recording-Co').length, 0);
	const found = run('Pneumonoultramicroscopic-x');
	assert.deepEqual(found.map((p) => p.at).sort(), [
		'entities[2].label',
		'invalid[0].reason',
		'shown.sort-f.line',
		'text',
	]);
	assert.ok(
		found.every((p) => p.message.includes('Pneumonoultramicroscopic-')),
	);
});

test('rule 5: lines', () => {
	const line = (text: string) =>
		edit(readyFiles(), SET, (s) => {
			s.entities[0].explain.hard = text;
		});
	const at = 'entities[0].explain.hard';
	expectProblem(
		line('Quicksort is a sorting algorithm that picks a pivot and recurses'),
		SET,
		/opens/,
		at,
	);
	expectProblem(line('x'.repeat(39)), SET, /40 to 140/, at);
	expectProblem(line(`${'x'.repeat(50)}.`), SET, /full stop/, at);
	expectProblem(
		line('Splits around a pivot. Then it recurses on both of the halves'),
		SET,
		/one sentence/,
		at,
	);
});

test('lineProblems names each fault in a line', () => {
	const names = ['Quicksort', 'partition-exchange sort'];
	assert.deepEqual(
		lineProblems(
			'Splits around a pivot and then recurses on both halves',
			names,
		),
		[],
	);
	assert.deepEqual(lineProblems('x'.repeat(141), names), [
		'40 to 140 characters',
	]);
	assert.deepEqual(
		lineProblems(` ${'x'.repeat(50)}\n${'y'.repeat(50)}`, names),
		['one line', 'space at an end'],
	);
	assert.deepEqual(
		lineProblems(`Does it. yes it does ${'z'.repeat(30)}`, names),
		[],
	);
	assert.deepEqual(
		lineProblems(`Does it! Yes it does ${'z'.repeat(30)}`, names),
		['more than one sentence'],
	);
	assert.deepEqual(
		lineProblems(
			`quicksort WAS a thing that people used ${'z'.repeat(20)}`,
			names,
		),
		['opens "Quicksort was"'],
	);
	assert.deepEqual(
		lineProblems(`Quicksorting is a thing ${'z'.repeat(30)}`, names),
		[],
	);
	assert.deepEqual(lineProblems('', names), ['40 to 140 characters']);
	assert.deepEqual(lineProblems('é'.repeat(40), names), []);
});

test('rule 6: fewer than 16 members', () => {
	expectProblem(readyFiles({ answers: 15 }), HARD, /16/);
});

test('rule 7: levels out of date', () => {
	const files = edit(readyFiles(), HARD, (p) => {
		p.picks = ['sort-c'];
	});
	expectProblem(
		files,
		HARD,
		/^levels are out of date: run node tools\/content\/levels\.ts h-sorting-algorithm$/,
	);
});

test('rule 7: a prompt that lists crowd is out of date when the simulated inputs change an answer count', () => {
	const SIM = 'sim/h-sorting-algorithm.json';
	const RARITY = 'rarity/h-sorting-algorithm.json';
	const typed = (inputs: string[]) => {
		const files = edit(
			edit(readyFiles(), HARD, (p) => {
				p.signals = ['panel', 'views', 'crowd'];
			}),
			SIM,
			(s) => {
				s.inputs = inputs;
				s.reviewed = {};
			},
		);
		const tree = treeOf(files);
		const [prompt] = tree.prompts;
		assert.ok(prompt !== undefined);
		return edit(files, RARITY, (r) => {
			r.answers = ratingOf(tree, prompt).rows;
		});
	};
	const outOfDate =
		/^levels are out of date: run node tools\/content\/levels\.ts/;
	const inputs = [...Array(30).fill('Sort B'), ...Array(10).fill('Sort C')];
	const before = typed(inputs);
	assert.ok(!problemsOf(before).some((p) => outOfDate.test(p.message)));
	const changed = edit(before, SIM, (s) => {
		s.inputs = [...Array(10).fill('Sort B'), ...Array(30).fill('Sort C')];
	});
	expectProblem(changed, HARD, outOfDate);
});

test('rule 7: no signals file', () => {
	const files = readyFiles();
	delete files['signals/sorts.json'];
	expectProblem(files, HARD, /no signals file/);
});

test('rule 7: a panel run missing', () => {
	const files = edit(readyFiles(), 'panel/h-sorting-algorithm.json', (p) => {
		p.runs = p.runs.filter((r: { run: number }) => r.run !== 5);
	});
	expectProblem(files, HARD, /run 5/);
});

test('rule 8: a name that belongs to two answers', () => {
	const files = edit(readyFiles(), SET, (s) => {
		s.entities[1].aliases = ['Quicksort'];
	});
	expectProblem(files, HARD, /belongs to both/);
});

test('rule 9: eggs', () => {
	expectProblem(
		relevel(
			edit(readyFiles(), HARD, (p) => {
				p.eggs = [];
			}),
		),
		HARD,
		/1 to 3 eggs/,
	);
	expectProblem(
		relevel(
			edit(readyFiles(), HARD, (p) => {
				p.eggs = ['quicksort'];
			}),
		),
		HARD,
		/level 5, 6 or 7/,
	);
	const last = treeOf(readyFiles()).prompts[0]?.eggs[0];
	expectProblem(
		relevel(
			edit(readyFiles(), SET, (s) => {
				const e = s.entities.find((x: { id: string }) => x.id === last);
				e.label = 'Sort of a long name x';
			}),
		),
		HARD,
		new RegExp(
			`^${last} cannot be typed in 20 characters: its shortest name has 21$`,
		),
	);
	assert.deepEqual(
		problemsOf(
			relevel(
				edit(readyFiles(), SET, (s) => {
					const e = s.entities.find((x: { id: string }) => x.id === last);
					e.label = 'A label of twenty-seven chars';
					e.aliases = ['506'];
				}),
			),
		).filter((p) => /20 characters/.test(p.message)),
		[],
	);
	expectProblem(
		relevel(
			edit(readyFiles(), SET, (s) => {
				const e = s.entities.find((x: { id: string }) => x.id === last);
				e.label = 'Sort of a long name x';
				e.aliases = ['Another name that is long'];
			}),
		),
		HARD,
		new RegExp(
			`^${last} cannot be typed in 20 characters: its shortest name has 21$`,
		),
	);
});

test('rule 9: an egg may be on level 5, and not on level 4', () => {
	const ready = readyFiles();
	const five = idsOnAuto(ready, 5)[0];
	const four = idsOnAuto(ready, 4)[0];
	assert.ok(five && four);
	assert.deepEqual(
		problemsOf(
			relevel(
				edit(ready, HARD, (p) => {
					p.eggs = [five];
				}),
			),
		),
		[],
	);
	expectProblem(
		relevel(
			edit(ready, HARD, (p) => {
				p.eggs = [four];
			}),
		),
		HARD,
		new RegExp(
			`^${four} is an egg on level 4; an egg must be on level 5, 6 or 7$`,
		),
	);
});

test('rules 11 and 12 count an egg on level 5 where its auto level puts it', () => {
	const ready = readyFiles();
	const five = idsOnAuto(ready, 5)[0];
	assert.ok(five);
	const files = relevel(
		edit(ready, HARD, (p) => {
			p.eggs = [five];
		}),
	);
	assert.ok(
		!problemsOf(files).some((p) =>
			/no answer on level|share of players on level/.test(p.message),
		),
	);
});

test('rule 10: an override that moves a level more than 2', () => {
	const files = relevel(
		edit(readyFiles(), HARD, (p) => {
			p.overrides = [{ id: 'quicksort', level: 4, reason: 'x' }];
		}),
	);
	expectProblem(files, HARD, /more than 2/);
});

test('rule 11: a level with no answer', () => {
	const ready = readyFiles();
	const sixes = idsOnAuto(ready, 6);
	const sevens = idsOnAuto(ready, 7);
	const egg = sixes[0];
	assert.ok(egg);
	const files = relevel(
		edit(ready, HARD, (p) => {
			p.eggs = [egg];
			p.overrides = overridden(sevens, 6);
		}),
	);
	expectProblem(files, HARD, /no answer on level 7/);
});

test('rule 12: the share of players on a level', () => {
	const ready = readyFiles();
	const files = relevel(
		edit(ready, HARD, (p) => {
			p.overrides = overridden(idsOnAuto(ready, 2), 3);
		}),
	);
	expectProblem(files, HARD, /share of players on level 2/);
});

test('rule 12: the share of players on a level is checked for lists of 40 or more only', () => {
	const share = /share of players on level/;
	for (const [answers, refused] of [
		[39, false],
		[40, true],
	] as const) {
		const ready = readyFiles({ answers });
		const files = relevel(
			edit(ready, HARD, (p) => {
				p.overrides = overridden(idsOnAuto(ready, 2), 3);
			}),
		);
		assert.equal(
			problemsOf(files).some((p) => share.test(p.message)),
			refused,
			`${answers} answers`,
		);
	}
});

test('rule 13: level 1 holds too many', () => {
	const ready = readyFiles({ answers: 100 });
	const files = relevel(
		edit(ready, HARD, (p) => {
			p.overrides = overridden(idsOnAuto(ready, 2).slice(0, 10), 1);
		}),
	);
	expectProblem(files, HARD, /level 1 holds/);
});

test('rule 13: levels 6 and 7 hold too many', () => {
	const ready = readyFiles({ answers: 100 });
	const files = relevel(
		edit(ready, HARD, (p) => {
			p.overrides = overridden(idsOnAuto(ready, 5).slice(0, 12), 6);
		}),
	);
	expectProblem(files, HARD, /levels 6 and 7 hold/);
});

test('rule 14: a list prompt with few known wrong answers', () => {
	const files = edit(readyFiles(), HARD, (p) => {
		p.invalid = p.invalid.slice(0, 4);
	});
	expectProblem(files, HARD, /5/);
});

test('rule 15: the sim file', () => {
	const gone = readyFiles();
	delete gone['sim/h-sorting-algorithm.json'];
	expectProblem(gone, HARD, /sim/);
	const noisy = edit(readyFiles(), 'sim/h-sorting-algorithm.json', (s) => {
		for (let i = 0; i < 10; i++) s.inputs[i] = 'zzzz';
		s.reviewed = { zzzz: 'noise' };
	});
	expectProblem(noisy, HARD, /3%/);
	const unreviewed = edit(readyFiles(), 'sim/h-sorting-algorithm.json', (s) => {
		for (let i = 0; i < 2; i++) s.inputs[i] = 'zzzz';
	});
	expectProblem(unreviewed, HARD, /zzzz.*not reviewed/);
});

test('rule 15: fewer than 300 inputs', () => {
	const files = edit(readyFiles(), 'sim/h-sorting-algorithm.json', (s) => {
		s.inputs = s.inputs.slice(0, 299);
	});
	expectProblem(files, HARD, /300/);
});

test('rule 16: a mark that no longer fits', () => {
	const files = edit(relevel(readyFiles()), SET, (s) => {
		s.entities[0].label = 'Quick sort';
	});
	expectProblem(files, HARD, /quicksort.*check/);
});

test('rule 16: too few of the other members are marked', () => {
	const ready = readyFiles();
	const tree = treeOf(ready);
	const rows = tree.rarity[0]?.answers ?? [];
	const keep = new Set(
		rows.filter((r) => r.level <= 3 || r.level === 8).map((r) => r.id),
	);
	const files = edit(ready, 'checked/sorts.json', (c) => {
		for (const id of Object.keys(c.checked)) {
			if (!keep.has(id)) delete c.checked[id];
		}
	});
	expectProblem(files, HARD, /20%/);
});

test('rule 16: no checked file', () => {
	const files = readyFiles();
	delete files['checked/sorts.json'];
	expectProblem(files, HARD, /checked/);
});

test('rule 17: review dates', () => {
	expectProblem(
		edit(readyFiles(), SET, (s) => {
			s.reviewBy = '2026-12-01';
		}),
		SET,
		/reviewBy/,
	);
	expectProblem(
		edit(readyFiles(), SET, (s) => {
			s.reviewBy = '2029-01-01';
		}),
		SET,
		/reviewBy/,
	);
});

test('rule 18: countries on the companies and people tracks', () => {
	const onCompanies = (files: Files) =>
		edit(files, STANDARD, (p) => {
			p.track = 'companies';
		});
	const base = onCompanies(readyFiles({ round: 'standard' }));
	expectProblem(relevel(base), STANDARD, /country/);
	const us = relevel(
		edit(base, SET, (s) => {
			for (const e of s.entities) e.facts.country = 'US';
		}),
	);
	expectProblem(us, STANDARD, /70%/);
	const flagged = edit(us, STANDARD, (p) => {
		p.flags = ['country'];
	});
	assert.ok(!problemsOf(flagged).some((p) => /70%/.test(p.message)));
});

test('rule 16: every member of a companies or people prompt needs its mark', () => {
	const COUNTRIES = ['US', 'GB', 'FR', 'DE', 'JP'];
	const onTrack = (round: 'standard' | 'hard', track: string) => {
		const file = round === 'standard' ? STANDARD : HARD;
		return relevel(
			edit(
				edit(readyFiles({ round }), file, (p) => {
					p.track = track;
				}),
				SET,
				(s) => {
					s.entities.forEach((e: Doc, i: number) => {
						e.facts.country = COUNTRIES[i % COUNTRIES.length];
					});
				},
			),
		);
	};
	const rareOf = (files: Files) => {
		const sample = treeOf(files);
		const prompt = sample.prompts[0];
		assert.ok(prompt);
		const rare = (sample.rarity[0]?.answers ?? []).find(
			(r) =>
				r.level === 5 &&
				!prompt.eggs.includes(r.id) &&
				!prompt.picks.includes(r.id),
		);
		assert.ok(rare);
		return rare.id;
	};
	const unmarked = (files: Files, id: string) =>
		edit(files, 'checked/sorts.json', (c) => {
			delete c.checked[id];
		});
	const cases = [
		{ round: 'standard', track: 'companies', file: STANDARD },
		{ round: 'hard', track: 'people', file: HARD },
	] as const;
	for (const { round, track, file } of cases) {
		const files = onTrack(round, track);
		const rare = rareOf(files);
		assert.deepEqual(problemsOf(files), []);
		expectProblem(
			unmarked(files, rare),
			file,
			new RegExp(`${rare} has no fact check`),
			rare,
		);
	}
	const how = onTrack('standard', 'how');
	const elsewhere = problemsOf(unmarked(how, rareOf(how)));
	assert.ok(!elsewhere.some((p) => /fact check/.test(p.message)));
});

function daysOf(named: string[], standardNamed: string[] = []): Files {
	const fill = (ids: string[], prefix: string) => [
		...ids,
		...Array.from({ length: 6 - ids.length }, (_, i) => `${prefix}-${i}`),
	];
	const hard = fill(named, 'none');
	const standard = fill(standardNamed, 'nada');
	return {
		'days.json': `${JSON.stringify(
			{
				batches: [
					{ from: '2026-12-20', days: [{ id: 'one', standard, hard }] },
				],
			},
			null,
			'\t',
		)}\n`,
	};
}

test('rule 19: a day names a prompt that is not ready', () => {
	const draft = edit(readyFiles(), HARD, (p) => {
		p.status = 'draft';
	});
	const files = {
		...draft,
		...daysOf(Array(6).fill('h-sorting-algorithm')),
	};
	expectProblem(files, 'days.json', /ready/, 'batches[0].days[0]');
});

test('rule 19: a prompt twice in a day', () => {
	const files = {
		...readyFiles(),
		...daysOf(Array(6).fill('h-sorting-algorithm')),
	};
	expectProblem(files, 'days.json', /twice/, 'batches[0].days[0]');
});

function withSecondPrompt(track: string, set = 'sorts'): Files {
	const other = edit(
		{ ...readyFiles(), 'prompts/hard/h-second.json': readyFiles()[HARD] ?? '' },
		'prompts/hard/h-second.json',
		(p) => {
			p.id = 'h-second';
			p.track = track;
			p.set = set;
		},
	);
	return relevel(other);
}

test('rule 19: one prompt per track', () => {
	const files = {
		...withSecondPrompt('algorithms'),
		...daysOf(['h-sorting-algorithm', 'h-second']),
	};
	expectProblem(
		files,
		'days.json',
		/2 hard prompts on track algorithms/,
		'batches[0].days[0]',
	);
	expectProblem(
		files,
		'days.json',
		/no .*track languages/,
		'batches[0].days[0]',
	);
});

test('rule 19: no two prompts of a day on one set', () => {
	const files = {
		...withSecondPrompt('languages'),
		...daysOf(['h-sorting-algorithm', 'h-second']),
	};
	expectProblem(files, 'days.json', /same set/, 'batches[0].days[0]');
});

function withSet(
	files: Files,
	id: string,
	over: { entities?: unknown[]; also?: string[]; promptTrack: string },
): Files {
	const set = edit(
		{ ...files, [`sets/${id}.json`]: files[SET] ?? '' },
		`sets/${id}.json`,
		(s) => {
			s.id = id;
			s.entities = over.entities ?? [];
			s.also = over.also ?? [];
		},
	);
	return edit(
		{ ...set, [`prompts/hard/h-${id}.json`]: files[HARD] ?? '' },
		`prompts/hard/h-${id}.json`,
		(p) => {
			p.id = `h-${id}`;
			p.set = id;
			p.track = over.promptTrack;
		},
	);
}

test('rule 19: prompts that share members', () => {
	const borrowed = Array.from({ length: 20 }, (_, k) => sampleEntity(k + 1).id);
	const files = withSet(readyFiles(), 'twos', {
		entities: [sampleEntity(500)],
		also: borrowed,
		promptTrack: 'languages',
	});
	expectProblem(
		{ ...files, ...daysOf(['h-sorting-algorithm', 'h-twos']) },
		'days.json',
		/share \d+% of the smaller/,
		'batches[0].days[0]',
	);
});

test('rule 19: at most one prompt of over 400 members per round', () => {
	const big = (from: number) =>
		Array.from({ length: 401 }, (_, k) => sampleEntity(from + k));
	let files = withSet(readyFiles(), 'big', {
		entities: big(1000),
		promptTrack: 'languages',
	});
	files = withSet(files, 'huge', {
		entities: big(2000),
		promptTrack: 'systems',
	});
	expectProblem(
		{ ...files, ...daysOf(['h-sorting-algorithm', 'h-big', 'h-huge']) },
		'days.json',
		/400/,
		'batches[0].days[0]',
	);
});

function reasoned(reason: string, duringPlay = true, files = readyFiles()) {
	return edit(files, HARD, (p) => {
		p.invalid[0].reason = reason;
		p.invalid[0].duringPlay = duringPlay;
	});
}

const rule20 = (files: Files) =>
	problemsOf(files).filter((p) => /above level 1/.test(p.message));

test('rule 20: a reason shown during play that names an answer above level 1', () => {
	assert.deepEqual(
		rule20(
			reasoned(
				'Not a sorting algorithm, though it is often confused with Sort M',
			),
		),
		[
			{
				file: HARD,
				at: 'invalid[0].reason',
				message:
					'open-1: the reason names Sort M ("Sort M"), an answer above level 1; a reason shown during play must not',
			},
		],
	);
	expectProblem(
		reasoned(
			'Not a sorting algorithm, though it is often confused with sort an',
		),
		HARD,
		/names Sort AN \("sort an"\), an answer above level 1/,
		'invalid[0].reason',
	);
});

test('rule 20: the same reason not shown during play, or naming an answer on level 1', () => {
	assert.deepEqual(
		rule20(
			reasoned(
				'Not a sorting algorithm, though it is often confused with Sort M',
				false,
			),
		),
		[],
	);
	assert.deepEqual(
		rule20(
			reasoned(
				'Not a sorting algorithm, though it is often confused with Sort B',
			),
		),
		[],
	);
});

test('rule 20: an alternate name counts, folded as the matcher folds it', () => {
	const files = relevel(
		edit(readyFiles(), SET, (s) => {
			const e = s.entities.find((x: { id: string }) => x.id === 'sort-m');
			e.aliases = ['Mergé-Shuffle'];
		}),
	);
	expectProblem(
		reasoned(
			'Not a sorting algorithm, and no kin of the merge shuffle',
			true,
			files,
		),
		HARD,
		/names Sort M \("merge shuffle"\), an answer above level 1/,
		'invalid[0].reason',
	);
	assert.deepEqual(
		rule20(
			reasoned(
				'Not a sorting algorithm, and no kin of the mergeshuffling',
				true,
				files,
			),
		),
		[],
	);
});

function renamed(label: string, files = readyFiles()) {
	return relevel(
		edit(files, SET, (s) => {
			const e = s.entities.find((x: { id: string }) => x.id === 'sort-m');
			e.label = label;
		}),
	);
}

test('rule 20: a possessive, a plural and a spaced name meet the member on its key', () => {
	const files = renamed('Heapsort');
	const cases: [string, string][] = [
		["Not a sorting algorithm, unlike Heapsort's cousin", "Heapsort's"],
		['Not a sorting algorithm, and nobody calls it heap sorts', 'heap sorts'],
		[
			'Not a sorting algorithm, though it is not a Heap sort either',
			'Heap sort',
		],
		['Not a sorting algorithm, just some heapsorts', 'heapsorts'],
	];
	for (const [reason, words] of cases) {
		expectProblem(
			reasoned(reason, true, files),
			HARD,
			new RegExp(`names Heapsort \\("${words}"\\), an answer above level 1`),
			'invalid[0].reason',
		);
	}
	const timsort = renamed('Timsort');
	expectProblem(
		reasoned(
			"Not a sorting algorithm, whatever Timsort's author did",
			true,
			timsort,
		),
		HARD,
		/names Timsort \("Timsort's"\)/,
		'invalid[0].reason',
	);
});

test('rule 20: a bare part of a name, a level 1 name and a one-letter name are allowed', () => {
	const files = renamed('Alpha Beta sort');
	assert.deepEqual(
		rule20(
			reasoned(
				'Not a sorting algorithm, it is only a beta test of words',
				true,
				files,
			),
		),
		[],
	);
	assert.deepEqual(
		rule20(
			reasoned(
				'Not a sorting algorithm, though it is often confused with Sort B',
			),
		),
		[],
	);
	assert.deepEqual(
		rule20(
			reasoned(
				'Not a sorting algorithm, whatever m stands for',
				true,
				renamed('M'),
			),
		),
		[],
	);
});

function helped(help: string, status = 'ready') {
	return edit(readyFiles({ round: 'standard' }), STANDARD, (p) => {
		p.help = help;
		p.status = status;
	});
}

test('rule 21: a help line that names an answer above level 1', () => {
	expectProblem(
		helped('Think of the kind that Sort M belongs to.'),
		STANDARD,
		/^the help line names Sort M \("Sort M"\), an answer above level 1$/,
		'help',
	);
	assert.deepEqual(
		problemsOf(helped('Think of the kind that Sort B belongs to.')).filter(
			(p) => /help line/.test(p.message),
		),
		[],
	);
});

test('rule 21: a draft is not held to it', () => {
	assert.deepEqual(
		problemsOf(
			helped('Think of the kind that Sort M belongs to.', 'draft'),
		).filter((p) => /help line/.test(p.message)),
		[],
	);
});

function named(files: Files, id: string, names: string[]) {
	return relevel(
		edit(files, SET, (s) => {
			const e = s.entities.find((x: { id: string }) => x.id === id);
			e.aliases = names;
		}),
	);
}

test('rule 20: a name the prompt adds in extra counts', () => {
	const files = edit(readyFiles(), HARD, (p) => {
		p.extra = { 'sort-m': ['Merge shuffle'] };
	});
	expectProblem(
		reasoned(
			'Not a sorting algorithm, and no kin of merge shuffle',
			true,
			files,
		),
		HARD,
		/names Sort M \("merge shuffle"\), an answer above level 1/,
		'invalid[0].reason',
	);
});

test('rule 20: a sign counts, even on a plain-names prompt', () => {
	const files = named(readyFiles(), 'sort-m', ['#']);
	const reason = 'Not a sorting algorithm, only the # sign';
	expectProblem(
		reasoned(reason, true, files),
		HARD,
		/names Sort M \("#"\), an answer above level 1/,
		'invalid[0].reason',
	);
	const plain = edit(reasoned(reason, true, files), HARD, (p) => {
		p.flags = ['plain-names'];
	});
	expectProblem(plain, HARD, /names Sort M \("#"\)/, 'invalid[0].reason');
});

test('rule 20: on a plain-names prompt a single ordinary word is allowed and a longer name is not', () => {
	const files = edit(
		named(named(readyFiles(), 'sort-m', ['home']), 'sort-n', ['page up']),
		HARD,
		(p) => {
			p.flags = ['plain-names'];
		},
	);
	assert.deepEqual(
		rule20(reasoned('Not a sorting algorithm, go home now', true, files)),
		[],
	);
	expectProblem(
		reasoned('Not a sorting algorithm, press page up now', true, files),
		HARD,
		/names Sort N \("page up"\), an answer above level 1/,
		'invalid[0].reason',
	);
});

test('rule 20: on a plain-names prompt a hyphenated name is compared, a single word is not', () => {
	const files = edit(
		named(named(readyFiles(), 'sort-m', ['home']), 'sort-n', ['page up']),
		HARD,
		(p) => {
			p.flags = ['plain-names'];
		},
	);
	expectProblem(
		reasoned('Not a sorting algorithm, press Page-Up now', true, files),
		HARD,
		/names Sort N \("Page-Up"\), an answer above level 1/,
		'invalid[0].reason',
	);
	assert.deepEqual(
		rule20(reasoned('Not a sorting algorithm, go home now', true, files)),
		[],
	);
});

test('rule 20: the plural of a derived key is not compared', () => {
	const files = renamed('Bubble sort');
	assert.deepEqual(
		rule20(
			reasoned(
				'Not a sorting algorithm, only some bubbles in a pot',
				true,
				files,
			),
		),
		[],
	);
	expectProblem(
		reasoned('Not a sorting algorithm, only a bubble in a pot', true, files),
		HARD,
		/names Bubble sort \("bubble"\)/,
		'invalid[0].reason',
	);
});

test('rule 20: two ordinary words that join into a short name are allowed', () => {
	assert.deepEqual(
		rule20(
			reasoned('Not a sorting algorithm, it is a test', true, renamed('ISA')),
		),
		[],
	);
});

test('rule 20: a derived key of five words is found and one of six is not', () => {
	expectProblem(
		reasoned(
			'Not a sorting algorithm, only alpha beta gamma delta epsilon',
			true,
			renamed('Alpha Beta Gamma Delta Epsilonsort'),
		),
		HARD,
		/names Alpha Beta Gamma Delta Epsilonsort \("alpha beta gamma delta epsilon"\)/,
		'invalid[0].reason',
	);
	assert.deepEqual(
		rule20(
			reasoned(
				'Not a sorting algorithm, only alpha beta gamma delta epsilon zeta',
				true,
				renamed('Alpha Beta Gamma Delta Epsilon Zetasort'),
			),
		),
		[],
	);
});

test('rule 21: a name the prompt adds in extra counts in the help line', () => {
	const files = edit(helped('Think of a merge shuffle.'), STANDARD, (p) => {
		p.extra = { 'sort-m': ['Merge shuffle'] };
	});
	expectProblem(
		files,
		STANDARD,
		/^the help line names Sort M \("merge shuffle"\), an answer above level 1$/,
		'help',
	);
});

test('rule 20: a key the matcher derives by dropping an affix counts', () => {
	expectProblem(
		reasoned(
			'Not a sorting algorithm, only a bubble in a pot',
			true,
			renamed('Bubble sort'),
		),
		HARD,
		/names Bubble sort \("bubble"\), an answer above level 1/,
		'invalid[0].reason',
	);
	assert.deepEqual(
		rule20(
			reasoned('Not a sorting algorithm, whatever the letter m stands for'),
		),
		[],
	);
});

test('rule 20: a draft is not held to it', () => {
	const files = edit(
		reasoned(
			'Not a sorting algorithm, though it is often confused with Sort M',
		),
		HARD,
		(p) => {
			p.status = 'draft';
		},
	);
	assert.deepEqual(rule20(files), []);
});

test('a draft is held to its references and its lines, nothing more', () => {
	const files = edit(readyFiles(), HARD, (p) => {
		p.status = 'draft';
		p.invalid = [];
	});
	delete files['sim/h-sorting-algorithm.json'];
	assert.deepEqual(checkTree(shapeTree(readFiles(files).raw).tree), []);
});

test('a retired prompt is held like a draft', () => {
	const files = edit(readyFiles(), HARD, (p) => {
		p.status = 'retired';
		p.invalid = [];
	});
	delete files['sim/h-sorting-algorithm.json'];
	assert.deepEqual(problemsOf(files), []);
});

test('a draft still answers for its references', () => {
	const files = edit(readyFiles(), HARD, (p) => {
		p.status = 'draft';
		p.eggs = ['nobody'];
	});
	expectProblem(files, HARD, /nobody/);
});

test('where the formula itself is off target, it is not a problem', () => {
	assert.deepEqual(
		checkTree(readyTree({ answers: 100, round: 'standard' })),
		[],
	);
});

test('rejected inputs are counted with repeats and listed once', () => {
	const tree = readyTree();
	const prompt = tree.prompts[0];
	assert.ok(prompt);
	const sim = {
		prompt: prompt.id,
		inputs: ['Quicksort', 'zzzz', 'zzzz', 'Wrong 1'],
		reviewed: {},
	};
	assert.deepEqual(simResult(packPrompt(tree, prompt), sim), {
		inputs: 4,
		rejected: ['zzzz', 'zzzz'],
		unreviewed: ['zzzz'],
		noise: 0,
	});
});

test('noise is counted with repeats, only among rejected inputs', () => {
	const tree = readyTree();
	const prompt = tree.prompts[0];
	assert.ok(prompt);
	const sim = {
		prompt: prompt.id,
		inputs: ['Quicksort', 'zzzz', 'zzzz', 'idk', 'Wrong 1'],
		reviewed: { zzzz: 'noise: lol', Quicksort: 'noise: no', idk: 'a joke' },
	};
	assert.deepEqual(simResult(packPrompt(tree, prompt), sim), {
		inputs: 5,
		rejected: ['zzzz', 'zzzz', 'idk'],
		unreviewed: [],
		noise: 2,
	});
});

test('an input called constructor with no review is unreviewed, not noise', () => {
	const tree = readyTree();
	const prompt = tree.prompts[0];
	assert.ok(prompt);
	const sim = { prompt: prompt.id, inputs: ['constructor'], reviewed: {} };
	assert.deepEqual(simResult(packPrompt(tree, prompt), sim), {
		inputs: 1,
		rejected: ['constructor'],
		unreviewed: ['constructor'],
		noise: 0,
	});
});

test('problems come sets first, then prompts, then days, each by id', () => {
	const files = edit(
		edit(readyFiles(), SET, (s) => {
			s.also = ['nobody'];
		}),
		HARD,
		(p) => {
			p.eggs = ['nobody'];
		},
	);
	const kinds = problemsOf({
		...files,
		...daysOf(Array(6).fill('h-sorting-algorithm')),
	}).map((p) => p.file.split('/')[0]);
	const order = ['sets', 'prompts', 'days.json'];
	const ranks = kinds.map((k) => order.indexOf(k ?? ''));
	assert.ok(!ranks.includes(-1));
	assert.deepEqual(
		ranks,
		[...ranks].sort((a, b) => a - b),
	);
});

test('constructor is an id like any other', () => {
	const files = relevel(
		edit(readyFiles(), SET, (s) => {
			s.entities[5].id = 'constructor';
		}),
	);
	assert.deepEqual(problemsOf(files), []);
	const bad = relevel(
		edit(files, HARD, (p) => {
			p.eggs = ['constructor'];
		}),
	);
	expectProblem(bad, HARD, /constructor/);
});

function inputs(files: Files, rejected: number, reviewed: boolean): Files {
	return edit(files, 'sim/h-sorting-algorithm.json', (s) => {
		for (let i = 0; i < rejected; i++) s.inputs[i] = 'zzzz';
		if (reviewed) s.reviewed = { zzzz: 'noise' };
	});
}

test('rule 15: nine rejected of 300 fail and eight pass', () => {
	expectProblem(inputs(readyFiles(), 9, true), HARD, /3%/);
	assert.deepEqual(problemsOf(inputs(readyFiles(), 8, true)), []);
});

function crowd(files: Files, attempts: number, noise: number, why: string) {
	return edit(files, 'sim/h-sorting-algorithm.json', (s) => {
		for (let i = 0; i < attempts; i++) s.inputs[i] = 'zzzz';
		for (let i = 0; i < noise; i++) s.inputs[attempts + i] = 'qqqq';
		s.reviewed = { zzzz: 'wrong', ...(why === '' ? {} : { qqqq: why }) };
	});
}

test('rule 15: noise is reviewed but does not count toward the 3%', () => {
	assert.deepEqual(
		problemsOf(crowd(readyFiles(), 8, 20, 'noise: not an attempt')),
		[],
	);
	expectProblem(
		crowd(readyFiles(), 9, 20, 'noise: not an attempt'),
		HARD,
		/^9 of 300 simulated inputs are rejected attempts at an answer \(3%\), fewer than 3% are allowed$/,
	);
	assert.deepEqual(problemsOf(crowd(readyFiles(), 0, 20, 'noise:')), []);
});

test('rule 15: at most a tenth of the inputs may be noise', () => {
	assert.deepEqual(
		problemsOf(crowd(readyFiles(), 0, 30, 'noise: not an attempt')),
		[],
	);
	expectProblem(
		crowd(readyFiles(), 0, 31, 'noise: not an attempt'),
		HARD,
		/^31 of 300 simulated inputs are reviewed as noise; at most a tenth may be$/,
	);
});

test('rule 15: noise with no review is still a problem', () => {
	expectProblem(
		crowd(readyFiles(), 0, 20, ''),
		HARD,
		/"qqqq" is rejected and not reviewed/,
	);
});

function holdOn(ready: Files, from: number, to: number, count: number): Files {
	return relevel(
		edit(ready, HARD, (p) => {
			p.overrides = overridden(idsOnAuto(ready, from).slice(0, count), to);
		}),
	);
}

function holds(files: Files, pattern: RegExp): boolean {
	return problemsOf(files).some((p) => pattern.test(p.message));
}

test('rule 13: level 1 holds 15% and no more', () => {
	const ready = readyFiles({ answers: 100 });
	const own = idsOnAuto(ready, 1).length;
	assert.ok(own < 15);
	assert.ok(!holds(holdOn(ready, 2, 1, 15 - own), /level 1 holds/));
	assert.ok(holds(holdOn(ready, 2, 1, 16 - own), /level 1 holds/));
});

test('rule 13: levels 6 and 7 hold 30% and no more', () => {
	const ready = readyFiles({ answers: 100 });
	const own = idsOnAuto(ready, 6).length + idsOnAuto(ready, 7).length;
	assert.ok(own < 30);
	assert.ok(!holds(holdOn(ready, 5, 6, 30 - own), /levels 6 and 7 hold/));
	assert.ok(holds(holdOn(ready, 5, 6, 31 - own), /levels 6 and 7 hold/));
});

test('rule 18: 63 of 90 in one country pass and 64 fail', () => {
	const files = (inCountry: number) =>
		relevel(
			edit(
				edit(readyFiles({ round: 'standard', answers: 90 }), STANDARD, (p) => {
					p.track = 'companies';
				}),
				SET,
				(s) => {
					s.entities.forEach((e: { facts: { country: string } }, i: number) => {
						e.facts.country = i < inCountry ? 'US' : 'GB';
					});
				},
			),
		);
	assert.ok(!holds(files(63), /70%/));
	assert.ok(holds(files(64), /70%/));
});

test('rule 19: sharing exactly 10% of the smaller prompt passes, more fails', () => {
	const sharing = (k: number) => {
		const borrowed = Array.from(
			{ length: k },
			(_, i) => sampleEntity(i + 1).id,
		);
		const own = Array.from({ length: 40 - k }, (_, i) => sampleEntity(500 + i));
		return {
			...withSet(readyFiles(), 'twos', {
				entities: own,
				also: borrowed,
				promptTrack: 'languages',
			}),
			...daysOf(['h-sorting-algorithm', 'h-twos']),
		};
	};
	assert.ok(!holds(sharing(4), /share \d+%/));
	assert.ok(holds(sharing(5), /share \d+%/));
});

test('rule 19: one prompt of over 400 members is allowed', () => {
	const files = withSet(readyFiles(), 'big', {
		entities: Array.from({ length: 401 }, (_, k) => sampleEntity(1000 + k)),
		promptTrack: 'languages',
	});
	assert.ok(
		!holds({ ...files, ...daysOf(['h-sorting-algorithm', 'h-big']) }, /400/),
	);
});

test('rule 19: a day names a prompt of the other round', () => {
	const files = { ...readyFiles(), ...daysOf([], ['h-sorting-algorithm']) };
	expectProblem(
		files,
		'days.json',
		/h-sorting-algorithm is not a ready standard/,
		'batches[0].days[0]',
	);
});

test('rule 19: a prompt in two days', () => {
	const files = edit(
		{ ...readyFiles(), ...daysOf(['h-sorting-algorithm']) },
		'days.json',
		(v) => {
			const [first] = v.batches[0].days;
			v.batches.push({
				from: '2026-12-21',
				days: [
					{
						id: 'two',
						standard: first.standard.map((id: string) => `${id}-2`),
						hard: first.hard.map((id: string, i: number) =>
							i === 0 ? id : `${id}-2`,
						),
					},
				],
			});
		},
	);
	expectProblem(
		files,
		'days.json',
		/h-sorting-algorithm is in the day one already/,
		'batches[1].days[0]',
	);
	assert.equal(
		problemsOf(files).filter((p) => /already/.test(p.message)).length,
		1,
	);
});

test('rule 1: a set naming a source that is not in sources.json', () => {
	const files = edit(readyFiles(), SET, (s) => {
		s.sources = ['nowhere'];
	});
	expectProblem(files, SET, /nowhere/, 'sources[0]');
});

test('rule 2: an id that is not a member, in each list', () => {
	const rows: [string, (p: Doc) => void, string][] = [
		[
			'only',
			(p) => {
				p.only = ['nobody'];
			},
			'only[0]',
		],
		[
			'picks',
			(p) => {
				p.picks = ['nobody'];
			},
			'picks[0]',
		],
		[
			'exact',
			(p) => {
				p.exact = ['nobody'];
			},
			'exact[0]',
		],
		[
			'overrides',
			(p) => {
				p.overrides = [{ id: 'nobody', level: 3, reason: 'x' }];
			},
			'overrides[0]',
		],
		[
			'extra',
			(p) => {
				p.extra = { nobody: ['nope'] };
			},
			'extra.nobody',
		],
	];
	for (const [name, change, at] of rows) {
		const found = problemsOf(edit(readyFiles(), HARD, change));
		assert.ok(
			found.some(
				(p) =>
					p.file === HARD &&
					p.at === at &&
					/nobody.*not a member/.test(p.message),
			),
			`${name}: ${JSON.stringify(found)}`,
		);
	}
});

test('rule 2: a prompt whose set does not exist', () => {
	const files = edit(readyFiles(), HARD, (p) => {
		p.set = 'nowhere';
	});
	expectProblem(files, HARD, /nowhere.*does not exist/, 'set');
});

test('rule 5: a line that opens with an alias, and a bad standard line', () => {
	const files = edit(readyFiles(), SET, (s) => {
		s.entities[0].explain.hard =
			'partition-exchange sort is a name for it that few players know';
		s.entities[3].explain.standard = 'x'.repeat(39);
	});
	expectProblem(files, SET, /opens/, 'entities[0].explain.hard');
	expectProblem(files, SET, /40 to 140/, 'entities[3].explain.standard');
});

test('rule 7: a rarity file for another revision', () => {
	const files = edit(readyFiles(), 'rarity/h-sorting-algorithm.json', (r) => {
		r.revision = 2;
	});
	expectProblem(files, HARD, /out of date/);
});

test('rule 11: a level may be empty below 40 members', () => {
	const ready = readyFiles({ answers: 39 });
	const files = holdOn(ready, 1, 2, idsOnAuto(ready, 1).length);
	assert.ok(!holds(files, /no answer on level/));
});

test('rule 13: nothing about level 1 above 150 members', () => {
	const ready = readyFiles({ answers: 151 });
	const own = idsOnAuto(ready, 1).length;
	const files = holdOn(ready, 2, 1, 24 - own);
	assert.ok(!holds(files, /level 1 holds/));
});

test('rule 14: a registry set needs no wrong answers', () => {
	const files = edit(
		edit(readyFiles(), SET, (s) => {
			s.rule = 'registry';
		}),
		HARD,
		(p) => {
			p.invalid = p.invalid.slice(0, 4);
		},
	);
	assert.ok(!holds(files, /known wrong answers/));
});

test('rule 16: the egg and a pick each need their mark', () => {
	const marked = (picks: string[]) =>
		relevel(
			edit(readyFiles(), HARD, (p) => {
				p.picks = picks;
			}),
		);
	const without = (files: Files, id: string) =>
		edit(files, 'checked/sorts.json', (c) => {
			delete c.checked[id];
		});
	const egg = treeOf(readyFiles()).prompts[0]?.eggs[0];
	assert.ok(egg);
	expectProblem(without(marked([]), egg), HARD, /fact check/, egg);
	expectProblem(
		without(marked(['sort-c']), 'sort-c'),
		HARD,
		/fact check/,
		'sort-c',
	);
});

test('rule 17: 730 days pass and 731 fail', () => {
	const by = (date: string) =>
		problemsOf(
			edit(readyFiles(), SET, (s) => {
				s.reviewBy = date;
			}),
		);
	assert.deepEqual(by('2028-12-17'), []);
	assert.ok(by('2028-12-18').some((p) => /reviewBy/.test(p.message)));
});

test('rule 8: it still reports while the levels are out of date', () => {
	const stale = edit(readyFiles(), HARD, (p) => {
		p.picks = ['sort-c'];
	});
	const clash = edit(stale, SET, (s) => {
		s.entities[1].aliases = ['Quicksort'];
	});
	expectProblem(clash, HARD, /levels are out of date/);
	expectProblem(clash, HARD, /belongs to both/);
	expectProblem(inputs(stale, 10, true), HARD, /3%/);
	expectProblem(inputs(stale, 2, false), HARD, /zzzz.*not reviewed/);
});

test('rule 8: a draft is held to it, and a bare draft is fine', () => {
	const draft = edit(readyFiles(), HARD, (p) => {
		p.status = 'draft';
	});
	expectProblem(
		edit(draft, SET, (s) => {
			s.entities[1].aliases = ['Quicksort'];
		}),
		HARD,
		/belongs to both/,
	);
	const bare = edit(readyFiles(), HARD, (p) => {
		p.status = 'draft';
		p.invalid = [];
	});
	for (const gone of [
		'signals/sorts.json',
		'panel/h-sorting-algorithm.json',
		'rarity/h-sorting-algorithm.json',
		'sim/h-sorting-algorithm.json',
	]) {
		delete bare[gone];
	}
	assert.deepEqual(problemsOf(bare), []);
});

test('rule 8: a retired prompt is not compiled', () => {
	const files = edit(
		edit(readyFiles(), HARD, (p) => {
			p.status = 'retired';
		}),
		SET,
		(s) => {
			s.entities[1].aliases = ['Quicksort'];
		},
	);
	assert.ok(!holds(files, /belongs to both/));
});

test('rule 16: a pick lifted by an override still needs its mark', () => {
	const ready = readyFiles();
	const id = idsOnAuto(ready, 3)[0];
	assert.ok(id);
	const relevelled = relevel(
		edit(ready, HARD, (p) => {
			p.picks = [id];
			p.overrides = [{ id, level: 5, reason: 'x' }];
		}),
	);
	const row = treeOf(relevelled).rarity[0]?.answers.find((r) => r.id === id);
	assert.equal(row?.level, 5);
	const files = edit(relevelled, 'checked/sorts.json', (c) => {
		delete c.checked[id];
	});
	expectProblem(files, HARD, /fact check/, id);
	expectProblem(
		files,
		HARD,
		new RegExp(`${id} is in both picks and overrides`),
	);
});

test('a line with initials, an abbreviation or Yahoo! is one sentence', () => {
	for (const text of [
		'Designed by Edsger W. Dijkstra in 1981 to sort in place with almost no extra moves',
		'Published by J. W. J. Williams in 1964 together with the binary heap it sorts with',
		'Used to sort punched cards for the U.S. Census long before stored-program computers',
		'Once used by Yahoo! Inc. to order search results before they reached the page',
	]) {
		assert.deepEqual(lineProblems(text, []), [], text);
	}
});

test('a line that really is two sentences is still refused', () => {
	for (const text of [
		'Splits the list around a pivot and recurses. It is fast in practice on most data',
		'Swaps neighbours until nothing moves! Every first course in programming teaches it',
	]) {
		assert.deepEqual(lineProblems(text, []), ['more than one sentence'], text);
	}
});

test('onlyFor keeps the problems that belong to a name and no others', () => {
	const at = (file: string, message: string): Problem => ({
		file,
		at: '',
		message,
	});
	const mine = at('sets/sorts.json', 'a problem');
	const other = at('sets/sorts-2.json', 'a problem');
	const prompt = at('prompts/hard/h-sorting-algorithm.json', 'a problem');
	const signal = at('signals/sorts.json', 'a problem');
	const wholeTree = at('', 'x is in two sets: sorts and sorts-2');
	const mentions = at('days.json', 'h-sort is not a prompt');
	const all = [mine, other, prompt, signal, wholeTree, mentions];
	assert.deepEqual(onlyFor(all, ['sorts']), [mine, signal, wholeTree]);
	assert.deepEqual(onlyFor(all, ['sort']), []);
	assert.deepEqual(onlyFor(all, ['h-sorting-algorithm']), [prompt]);
	assert.deepEqual(onlyFor(all, ['h-sort']), [mentions]);
	assert.deepEqual(onlyFor(all, ['sorts-2']), [other, wholeTree]);
	assert.deepEqual(onlyFor(all, ['hard']), [prompt]);
	assert.deepEqual(onlyFor(all, []), []);
});

test('a duplicated entity is a problem for both sets and for neither stranger', () => {
	const files = edit(
		{
			...readyFiles(),
			'sets/third.json': readyFiles()[SET] ?? '',
		},
		'sets/third.json',
		(s) => {
			s.id = 'third';
		},
	);
	const problems = problemsOf(files);
	const both = onlyFor(problems, ['sorts']);
	assert.ok(
		both.some((p) => /is in two sets: sorts and third/.test(p.message)),
	);
	assert.deepEqual(
		onlyFor(problems, ['third']).filter((p) => p.message.includes('two sets')),
		onlyFor(problems, ['sorts']).filter((p) => p.message.includes('two sets')),
	);
	assert.deepEqual(onlyFor(problems, ['unrelated']), []);
});

function shownIn(text: string, labels: string[], plain = false) {
	let files = readyFiles();
	files = relevel(
		edit(files, SET, (set) => {
			labels.forEach((label, i) => {
				set.entities[i + 1].label = label;
			});
		}),
	);
	const tree = treeOf(files);
	const prompt = tree.prompts[0];
	const shown = new Set(
		labels.map((_, i) => tree.sets[0]?.entities[i + 1]?.id),
	);
	const rows = (tree.rarity[0]?.answers ?? []).map((r) => ({
		...r,
		level: shown.has(r.id) ? 3 : 1,
	}));
	assert.ok(prompt);
	const index = nameIndex(tree, prompt, packPrompt(tree, prompt), rows);
	return shownName(text, index, plain);
}

test("shownName says which of the text's own words matched", () => {
	const labels = ['Heapsort', 'Timsort'];
	assert.deepEqual(shownIn('nothing like Heap sort at all', labels), {
		label: 'Heapsort',
		words: 'Heap sort',
	});
	assert.deepEqual(shownIn('some heap sorts here', labels), {
		label: 'Heapsort',
		words: 'heap sorts',
	});
	assert.deepEqual(shownIn("whatever Timsort's author did", labels), {
		label: 'Timsort',
		words: "Timsort's",
	});
	assert.equal(shownIn('a sorting of words', labels), null);
});

test('shownName finds nothing in ordinary words that only join into a name', () => {
	const labels = ['Aside', 'THEAD', 'async', 'Await'];
	for (const text of [
		'a side effect',
		'the ad network',
		'a sync loop',
		'a wait',
		'for the ad and the network',
	]) {
		assert.equal(shownIn(text, labels), null, text);
	}
});

test('shownName finds a name written out as its own words, whatever the words', () => {
	const labels = ['The Onion Router', 'Is Not'];
	assert.deepEqual(shownIn('It is the onion router for you', labels), {
		label: 'The Onion Router',
		words: 'the onion router',
	});
	assert.deepEqual(shownIn('this is not that', labels), {
		label: 'Is Not',
		words: 'is not',
	});
});

test('rules 20 and 21 do not compare single ordinary words on a prompt flagged plain-names', () => {
	const files = named(readyFiles(), 'sort-m', ['Mergeshuffle']);
	const reason =
		'Not a sorting algorithm, though it is often confused with Mergeshuffle';
	const hard = edit(reasoned(reason, true, files), HARD, (p) => {
		p.flags = ['plain-names'];
	});
	assert.deepEqual(rule20(hard), []);
	const help = edit(
		edit(
			named(readyFiles({ round: 'standard' }), 'sort-m', ['Mergeshuffle']),
			STANDARD,
			(p) => {
				p.help = 'Think of the kind that Mergeshuffle belongs to.';
			},
		),
		STANDARD,
		(p) => {
			p.flags = ['plain-names'];
		},
	);
	assert.deepEqual(
		problemsOf(help).filter((p) => /help line/.test(p.message)),
		[],
	);
});

test('an entity that links to the Esolang wiki must list esolang among its sources', () => {
	const withSource = (files: Files) =>
		edit(files, 'sources.json', (list) => {
			list.push({
				id: 'esolang',
				name: 'Esolang wiki',
				url: 'https://esolangs.org/',
				licence: 'CC0-1.0',
				attribution: '',
				version: 'live',
				retrieved: '2026-12-18',
			});
		});
	const base = (sources: string[], over: (e: Doc) => void) =>
		withSource(
			edit(readyFiles(), SET, (s) => {
				const e = s.entities[1];
				e.sources = sources;
				over(e);
			}),
		);
	const id = treeOf(readyFiles()).sets[0]?.entities[1]?.id;
	const message = `${id} links to the Esolang wiki and does not list esolang among its sources`;
	for (const over of [
		(e: Doc) => {
			e.lookup = { esolang: 'Deadfish' };
		},
		(e: Doc) => {
			e.link = 'https://esolangs.org/wiki/Deadfish';
		},
	]) {
		assert.ok(
			problemsOf(base(['wikidata'], over)).some((p) => p.message === message),
		);
		assert.ok(
			!problemsOf(base(['wikidata', 'esolang'], over)).some(
				(p) => p.message === message,
			),
		);
	}
});

const REASON = 'Its article is about a much bigger subject than the answer';

function withPanelOnly(
	change: (p: Doc) => void,
	files: Files = readyFiles(),
): Files {
	return edit(files, HARD, change);
}

test('panelOnly: an id that is not an answer of the prompt', () => {
	const files = withPanelOnly((p) => {
		p.panelOnly = [{ id: 'nobody', reason: REASON }];
	});
	expectProblem(
		files,
		HARD,
		/^panelOnly names nobody, which is not an answer of this prompt$/,
		'panelOnly[0]',
	);
});

test('panelOnly: an id named twice', () => {
	const files = withPanelOnly((p) => {
		p.panelOnly = [
			{ id: 'sort-b', reason: REASON },
			{ id: 'sort-b', reason: REASON },
		];
	});
	expectProblem(files, HARD, /^panelOnly names sort-b twice$/, 'panelOnly[1]');
});

test('panelOnly: a reason of 19 or 201 characters, and 20 and 200 pass', () => {
	for (const length of [19, 201]) {
		const files = withPanelOnly((p) => {
			p.panelOnly = [{ id: 'sort-b', reason: 'x'.repeat(length) }];
		});
		expectProblem(
			files,
			HARD,
			/^panelOnly reason for sort-b must be 20 to 200 characters$/,
			'panelOnly[0].reason',
		);
	}
	for (const length of [20, 200]) {
		const files = withPanelOnly((p) => {
			p.panelOnly = [{ id: 'sort-b', reason: 'x'.repeat(length) }];
		});
		assert.ok(!holds(files, /^panelOnly reason/));
	}
});

test('panelOnly: a prompt that ranks every answer on the panel alone', () => {
	const files = withPanelOnly((p) => {
		p.signals = ['panel'];
		p.panelOnly = [{ id: 'sort-b', reason: REASON }];
	});
	expectProblem(
		files,
		HARD,
		/^panelOnly names answers, but this prompt already ranks every answer on the panel alone$/,
		'panelOnly',
	);
});

test('panelOnly: a prompt whose signals do not list the panel', () => {
	const files = withPanelOnly((p) => {
		p.panelOnly = [{ id: 'sort-b', reason: REASON }];
	});
	const tree = treeOf(files);
	const prompt = tree.prompts.find((x) => x.id === 'h-sorting-algorithm');
	assert.ok(prompt);
	assert.deepEqual(
		panelOnlyProblems(tree, { ...prompt, signals: ['views', 'langs'] }).map(
			(f) => f.message,
		),
		["panelOnly needs the panel among this prompt's signals"],
	);
	assert.deepEqual(
		panelOnlyProblems(tree, prompt).map((f) => f.message),
		[],
	);
});

test('panelOnly: more than a third of the answers', () => {
	const ids = (n: number) =>
		Array.from({ length: n }, (_, i) => ({
			id: sampleEntity(i + 1).id,
			reason: REASON,
		}));
	const over = withPanelOnly(
		(p) => {
			p.panelOnly = ids(14);
		},
		readyFiles({ answers: 40 }),
	);
	expectProblem(
		over,
		HARD,
		/^panelOnly names 14 of 40 answers; when most of a list is like that, rank the whole list on the panel alone$/,
		'panelOnly',
	);
	const edge = withPanelOnly(
		(p) => {
			p.panelOnly = ids(13);
		},
		readyFiles({ answers: 39 }),
	);
	assert.ok(!holds(edge, /^panelOnly names \d+ of/));
});

const SHARED = 'prompts/hard/h-shared.json';

test('the shared sample tree has no problem', () => {
	assert.deepEqual(problemsOf(sharedFiles()), []);
});

test('shown names an answer of the set, its own label is not a new one, and its line is held to the rules for a line', () => {
	const shownOf = (shown: unknown) =>
		edit(sharedFiles(), SHARED, (p) => {
			p.shown = shown;
		});
	expectProblem(
		shownOf({ nonesuch: { label: 'Nothing' } }),
		SHARED,
		/^nonesuch is not a member of the set$/,
		'shown.nonesuch',
	);
	expectProblem(
		shownOf({ quicksort: { label: 'quick sort' } }),
		SHARED,
		/label is the entity's own/,
		'shown.quicksort.label',
	);
	expectProblem(
		shownOf({ quicksort: { line: 'A line of only thirty characters' } }),
		SHARED,
		/40 to 140 characters/,
		'shown.quicksort.line',
	);
	expectProblem(
		shownOf({
			quicksort: {
				line: 'Splits a list around a pivot and recurses. It is fast in practice on most data',
			},
		}),
		SHARED,
		/more than one sentence/,
		'shown.quicksort.line',
	);
});

test('rule 16: an answer shown on a prompt has its own mark, which goes stale with the shown words', () => {
	const files = sharedFiles();
	assert.deepEqual(problemsOf(files), []);
	const entity = treeOf(files)
		.sets.flatMap((x) => x.entities)
		.find((e) => e.id === 'quicksort');
	assert.ok(entity);
	expectProblem(
		edit(files, 'checked/shared.json', (c) => {
			delete c.checked['quicksort@h-shared'];
		}),
		SHARED,
		/^quicksort as shown on h-shared has no fact check$/,
		'quicksort@h-shared',
	);
	expectProblem(
		edit(files, 'checked/shared.json', (c) => {
			c.checked['quicksort@h-shared'] = fingerprint(entity, {
				label: SHOWN_LABEL,
				line: `${SHOWN_LINE} once`,
			});
		}),
		SHARED,
		/^quicksort as shown on h-shared changed after its fact check$/,
		'quicksort@h-shared',
	);
	expectProblem(
		edit(files, SHARED, (p) => {
			p.shown.quicksort.line = `${SHOWN_LINE} indeed`;
		}),
		SHARED,
		/^quicksort as shown on h-shared changed after its fact check$/,
	);
});

test('rule 20: a reason that says the shown label is a problem on that prompt only', () => {
	const reason = `Not a sorting algorithm, though kin of ${SHOWN_LABEL.toLowerCase()}`;
	const withReason = (files: Files, file: string) =>
		edit(files, file, (p) => {
			p.invalid[0].reason = reason;
			p.invalid[0].duringPlay = true;
		});
	const files = sharedFiles();
	expectProblem(
		withReason(files, SHARED),
		SHARED,
		new RegExp(`names ${SHOWN_LABEL} \\("${SHOWN_LABEL.toLowerCase()}"\\)`),
		'invalid[0].reason',
	);
	assert.deepEqual(rule20(withReason(files, HARD)), []);
});

test('rule 20: the own label of a shown entity still counts on that prompt', () => {
	expectProblem(
		edit(sharedFiles(), SHARED, (p) => {
			p.invalid[0].reason = 'Not a sorting algorithm, though kin of Quicksort';
			p.invalid[0].duringPlay = true;
		}),
		SHARED,
		/names Partitioner \("Quicksort"\), an answer above level 1/,
		'invalid[0].reason',
	);
});

function twoWithOneItem(over: (third: Doc) => void = () => {}): Files {
	return edit(
		{ ...readyFiles(), 'sets/third.json': readyFiles()[SET] ?? '' },
		'sets/third.json',
		(s) => {
			s.id = 'third';
			s.entities = [
				{ ...sampleEntity(500), id: 'quick-two', wikidata: 'Q486598' },
			];
			over(s);
		},
	);
}

test('one real thing has one id: two sets with one Wikidata item', () => {
	expectProblem(
		twoWithOneItem(),
		'sets/third.json',
		/^quick-two and sorts:quicksort are both Q486598: one real thing has one id$/,
		'entities[0].wikidata',
	);
	assert.ok(
		!problemsOf(twoWithOneItem()).some(
			(p) => p.file === 'sets/sorts.json' && /both Q/.test(p.message),
		),
	);
});

test('one real thing has one id: one set with two entities of one Wikidata item', () => {
	const files = edit(readyFiles(), SET, (s) => {
		s.entities[5].wikidata = 'Q486598';
	});
	expectProblem(
		files,
		SET,
		/^sort-f and sorts:quicksort are both Q486598: one real thing has one id$/,
		'entities[5].wikidata',
	);
});

test('one real thing has one id: apart in either set, or also, is no problem', () => {
	const reason =
		'A separate product of the same maker, not the thing the item describes';
	const both = (files: Files) =>
		problemsOf(files).filter((p) => /one real thing/.test(p.message));
	assert.equal(both(twoWithOneItem()).length, 1);
	assert.deepEqual(
		both(
			twoWithOneItem((s) => {
				s.apart = { 'quick-two': reason };
			}),
		),
		[],
	);
	assert.deepEqual(
		both(
			edit(twoWithOneItem(), SET, (s) => {
				s.apart = { quicksort: reason };
			}),
		),
		[],
	);
	assert.deepEqual(
		both(
			twoWithOneItem((s) => {
				s.entities = [sampleEntity(500)];
				s.also = ['quicksort'];
			}),
		),
		[],
	);
	const inOne = edit(readyFiles(), SET, (s) => {
		s.entities[5].wikidata = 'Q486598';
		s.apart = { 'sort-f': reason };
	});
	assert.deepEqual(both(inOne), []);
});

test('one real thing has one id: a third entity is compared with every earlier one', () => {
	const reason =
		'A separate product of the same maker, not the thing the item describes';
	const base = edit(twoWithOneItem(), SET, (s) => {
		s.apart = { quicksort: reason };
	});
	const files = edit(
		{ ...base, 'sets/zthird.json': base['sets/third.json'] ?? '' },
		'sets/zthird.json',
		(s) => {
			s.id = 'zthird';
			s.entities = [
				{ ...sampleEntity(501), id: 'quick-three', wikidata: 'Q486598' },
			];
		},
	);
	expectProblem(
		files,
		'sets/zthird.json',
		/^quick-three and third:quick-two are both Q486598: one real thing has one id$/,
		'entities[0].wikidata',
	);
});

test('an apart entry whose entity shares its Wikidata item with no other entity is a problem', () => {
	const reason =
		'A separate product of the same maker, not the thing the item describes';
	const message =
		'sort-f shares its Wikidata item with no other entity: "apart" has nothing to set it apart from';
	const alone = edit(readyFiles(), SET, (s) => {
		s.apart = { 'sort-f': reason };
	});
	expectProblem(alone, SET, new RegExp(`^${message}$`), 'apart.sort-f');
	const withItem = edit(readyFiles(), SET, (s) => {
		s.entities[5].wikidata = 'Q486598';
		s.apart = { 'sort-f': reason };
	});
	assert.ok(!problemsOf(withItem).some((p) => p.at === 'apart.sort-f'));
	const there = twoWithOneItem((s) => {
		s.apart = { 'quick-two': reason };
	});
	assert.ok(!problemsOf(there).some((p) => /apart/.test(p.at ?? '')));
});

test('the rule for an empty level 7 calls composites tied that agree to nine decimal places', () => {
	const rows = Array.from({ length: 45 }, (_, i) => {
		const tail = i >= 42;
		return {
			id: `id${String(i).padStart(2, '0')}`,
			signals: {},
			composite: tail ? 0.1 + (i - 42) * 1e-10 : 1 - i / 100,
			rank: i,
			share: 0.01,
			auto: tail ? 6 : 1,
			flags: [],
			level: tail ? 6 : 1,
		};
	});
	assert.deepEqual(emptyTopOnTie(rows), { size: 3, level: 6 });
});

function tiedTail(level: number) {
	return Array.from({ length: 45 }, (_, i) => {
		const tail = i >= 42;
		const at = tail ? level : 1 + (i % (level - 1));
		return {
			id: `id${String(i).padStart(2, '0')}`,
			signals: {},
			composite: tail ? 0.1 : 1 - i / 100,
			rank: i,
			share: 0.01,
			auto: at,
			flags: [],
			level: at,
		};
	});
}

const emptyLevelMessages = (rows: ReturnType<typeof tiedTail>) => {
	const tree = readyTree();
	const prompt = tree.prompts[0];
	assert.ok(prompt);
	return levelProblems(tree, prompt, rows)
		.map((f) => f.message)
		.filter((m) => /^no answer on level/.test(m));
};

test('a tie of the rarest answers on level 5 excuses empty levels 6 and 7 and a tie on level 4 excuses none', () => {
	const five = tiedTail(5);
	assert.deepEqual(emptyTopOnTie(five), { size: 3, level: 5 });
	assert.deepEqual(emptyLevelMessages(five), []);
	const four = tiedTail(4);
	assert.equal(emptyTopOnTie(four), null);
	assert.deepEqual(emptyLevelMessages(four), [
		'no answer on level 5',
		'no answer on level 6',
		'no answer on level 7',
	]);
});
