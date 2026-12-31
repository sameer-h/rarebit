import type { Round } from '../../src/core/types.ts';
import { fingerprint, membersOf } from '../../tools/content/pack.ts';
import { panelScores, runSeed } from '../../tools/content/panel.ts';
import { rate } from '../../tools/content/rarity.ts';
import { shapeTree } from '../../tools/content/shape.ts';
import { readFiles, standard } from '../../tools/content/tree.ts';
import type {
	Entity,
	PanelFile,
	Prompt,
	Tree,
} from '../../tools/content/types.ts';

// biome-ignore lint/suspicious/noExplicitAny: the shape tests build records that the types forbid
export type Doc = any;

function series(n: number): string {
	let name = '';
	for (let rest = n; rest > 0; rest = Math.floor((rest - 1) / 26)) {
		name = String.fromCharCode(65 + ((rest - 1) % 26)) + name;
	}
	return name;
}

export function sampleEntity(i: number) {
	const letters = series(i + 1);
	const id = `sort-${letters.toLowerCase()}`;
	return {
		id,
		label: `Sort ${letters}`,
		wikidata: null,
		aliases: [],
		explain: {
			standard: `A made-up sort used only by the tests, number ${i} in its list`,
		},
		link: `https://example.org/${id}`,
		facts: {},
		lookup: {},
		sources: ['wikidata'],
	};
}

const QUICKSORT = {
	id: 'quicksort',
	label: 'Quicksort',
	wikidata: 'Q486598',
	aliases: ['partition-exchange sort'],
	explain: {
		hard: 'Picks a pivot, splits the list around it and recurses; fast in practice, quadratic at worst',
	},
	link: 'https://en.wikipedia.org/wiki/Quicksort',
	facts: { year: 1959 },
	lookup: { wiki: 'Quicksort', so: 'quicksort' },
	sources: ['wikidata'],
};

const SOURCE = {
	id: 'wikidata',
	name: 'Wikidata',
	url: 'https://www.wikidata.org',
	licence: 'CC0 1.0',
	attribution: '',
	version: 'live',
	retrieved: '2026-12-18',
};

const SET = {
	id: 'sorts',
	title: 'Sorting algorithms',
	rule: 'curated',
	scope: 'Published algorithms whose purpose is to put a list in order.',
	sources: ['wikidata'],
	asOf: '2026-12-18',
	reviewBy: '2027-12-18',
	entities: [
		QUICKSORT,
		...Array.from({ length: 19 }, (_, k) => sampleEntity(k + 1)),
	],
	also: [],
};

const PROMPT = {
	id: 'h-sorting-algorithm',
	round: 'hard',
	track: 'algorithms',
	text: 'Name a sorting algorithm',
	scope:
		'Any published algorithm whose purpose is to put a list in order. Joke sorts count.',
	set: 'sorts',
	only: null,
	help: null,
	affixes: ['sort', 'algorithm'],
	typos: true,
	exact: [],
	extra: {},
	blocked: [],
	invalid: [],
	eggs: [],
	picks: [],
	overrides: [],
	signals: ['panel', 'views', 'langs', 'so'],
	flags: [],
	revision: 1,
	status: 'draft',
};

export const SHOWN_LABEL = 'Partitioner';
export const SHOWN_LINE =
	'Splits the list around a pivot and recurses, the one every textbook on sorting starts with';

export function sampleFiles(): Record<string, string> {
	return {
		'sources.json': standard([SOURCE]),
		'sets/sorts.json': standard(SET),
		'prompts/hard/h-sorting-algorithm.json': standard(PROMPT),
	};
}

export function edit(
	files: Record<string, string>,
	file: string,
	change: (value: Doc) => void,
): Record<string, string> {
	const value = JSON.parse(files[file] ?? 'null');
	change(value);
	return { ...files, [file]: standard(value) };
}

export function sampleExtras(): Record<string, string> {
	return {
		'signals/sorts.json': standard({
			set: 'sorts',
			window: { from: '2025-12', to: '2026-11' },
			fetched: '2026-12-18',
			entities: { quicksort: { views: 10, langs: 3, so: null } },
		}),
		'panel/h-sorting-algorithm.json': standard({
			prompt: 'h-sorting-algorithm',
			revision: 1,
			runs: [
				{
					run: 1,
					seed: 7,
					crowd: { quicksort: 60, other: 30, blank: 10 },
					familiarity: { quicksort: 4 },
					picks: [],
				},
			],
		}),
		'rarity/h-sorting-algorithm.json': standard({
			prompt: 'h-sorting-algorithm',
			revision: 1,
			answers: [
				{
					id: 'quicksort',
					signals: { panel: 0.5 },
					composite: 0.5,
					rank: 0,
					share: 0.1,
					auto: 3,
					flags: [],
					level: 3,
				},
			],
		}),
		'sim/h-sorting-algorithm.json': standard({
			prompt: 'h-sorting-algorithm',
			inputs: ['quick sort'],
			reviewed: { 'quick sort': 'quicksort' },
		}),
		'checked/sorts.json': standard({
			set: 'sorts',
			date: '2026-12-18',
			checked: { quicksort: '0123456789ab' },
		}),
	};
}

export function samplePrompt(): { prompt: Prompt; members: Entity[] } {
	return {
		prompt: { ...structuredClone(PROMPT), panelOnly: [], shown: {} } as Prompt,
		members: structuredClone(SET.entities) as Entity[],
	};
}

function panelOf(promptId: string, revision: number, ids: string[]): PanelFile {
	const first = ids[0] ?? '';
	const second = ids[1] ?? '';
	return {
		prompt: promptId,
		revision,
		runs: [1, 2, 3, 4, 5].map((run) => ({
			run,
			seed: runSeed(promptId, revision, run),
			crowd: { [first]: 50, [second]: 30, other: 20 },
			familiarity: Object.fromEntries(
				ids.map((id, i) => [id, 4 - Math.min(4, Math.floor(i / 4))]),
			),
			picks: [],
		})),
	};
}

export function samplePanel(count = 20): { file: PanelFile; ids: string[] } {
	const { prompt, members } = samplePrompt();
	const ids = Array.from({ length: count }, (_, i) =>
		i < members.length ? (members[i]?.id ?? '') : sampleEntity(i).id,
	);
	return { file: panelOf(prompt.id, prompt.revision, ids), ids };
}

function derived(tree: Tree, prompt: Prompt): Record<string, string> {
	const members = membersOf(tree, prompt);
	const ids = members.map((m) => m.id);
	const everyone = membersOf(tree, { ...prompt, only: null });
	const panel = panelOf(prompt.id, prompt.revision, ids);
	const scores = panelScores(panel, ids);
	const own = new Map(
		everyone.map((m, i) => [
			m.id,
			{
				views: 100000 / (i + 1),
				langs: Math.max(1, 60 - i),
				so: Math.max(0, 5000 - 200 * i),
			},
		]),
	);
	const signals = {
		set: prompt.set,
		window: { from: '2025-12', to: '2026-11' },
		fetched: '2026-12-18',
		entities: Object.fromEntries(own),
	};
	const answers = ids.map((id) => {
		const mine = own.get(id);
		return {
			id,
			values: {
				panel: scores.get(id) ?? 0,
				views: mine?.views ?? null,
				langs: mine?.langs ?? null,
				so: mine?.so ?? null,
			},
		};
	});
	const rows = rate({
		round: prompt.round,
		used: prompt.signals,
		answers,
		picks: prompt.picks,
		eggs: prompt.eggs,
		overrides: prompt.overrides,
		panelOnly: prompt.panelOnly.map((x) => x.id),
	});
	const labels = members.map((m) => m.label);
	return {
		[`signals/${prompt.set}.json`]: standard(signals),
		[`panel/${prompt.id}.json`]: standard(panel),
		[`rarity/${prompt.id}.json`]: standard({
			prompt: prompt.id,
			revision: prompt.revision,
			answers: rows,
		}),
		[`sim/${prompt.id}.json`]: standard({
			prompt: prompt.id,
			inputs: Array.from(
				{ length: 300 },
				(_, i) => labels[i % labels.length] ?? '',
			),
			reviewed: {},
		}),
		[`checked/${prompt.set}.json`]: standard({
			set: prompt.set,
			date: '2026-12-18',
			checked: {
				...Object.fromEntries(everyone.map((m) => [m.id, fingerprint(m)])),
				...Object.fromEntries(
					Object.entries(prompt.shown ?? {}).flatMap(([id, shown]) => {
						const entity = everyone.find((m) => m.id === id);
						return entity === undefined
							? []
							: [[`${id}@${prompt.id}`, fingerprint(entity, shown)]];
					}),
				),
			},
		}),
	};
}

export function readyFiles(
	over: { answers?: number; round?: Round } = {},
): Record<string, string> {
	const count = over.answers ?? 40;
	const round = over.round ?? 'hard';
	const plain = round === 'standard';
	let files = sampleFiles();
	const hardPath = 'prompts/hard/h-sorting-algorithm.json';
	const path = plain ? 'prompts/standard/s-sorting-algorithm.json' : hardPath;
	const promptText = files[hardPath] ?? '';
	delete files[hardPath];
	files[path] = promptText;
	files = edit(files, 'sets/sorts.json', (s) => {
		s.entities = [
			plain
				? {
						...QUICKSORT,
						explain: { standard: QUICKSORT.explain.hard },
					}
				: QUICKSORT,
			...Array.from({ length: count - 1 }, (_, k) => sampleEntity(k + 1)),
		];
	});
	const last = sampleEntity(count - 1).id;
	files = edit(files, path, (p) => {
		if (plain) {
			p.id = 's-sorting-algorithm';
			p.round = 'standard';
			p.track = 'how';
			p.help = 'Think of the ways a list ends up in order.';
			p.signals = ['panel', 'views', 'langs'];
		}
		p.invalid = [1, 2, 3, 4, 5].map((n) => ({
			id: `open-${n}`,
			forms: [`Wrong ${n}`],
			reason: `Not a sorting algorithm, only a test answer number ${n}`,
			duringPlay: n < 5,
		}));
		p.eggs = [last];
		p.status = 'ready';
	});
	return relevel(files);
}

export function relevel(files: Record<string, string>): Record<string, string> {
	const { tree } = shapeTree(readFiles(files).raw);
	let out = files;
	for (const prompt of tree.prompts) {
		out = { ...out, ...derived(tree, prompt) };
	}
	return out;
}

export function readyTree(
	over: { answers?: number; round?: Round } = {},
): Tree {
	return shapeTree(readFiles(readyFiles(over)).raw).tree;
}

export function sharedFiles(): Record<string, string> {
	let files = readyFiles();
	files = {
		...files,
		'sets/shared.json': files['sets/sorts.json'] ?? '',
		'prompts/hard/h-shared.json':
			files['prompts/hard/h-sorting-algorithm.json'] ?? '',
	};
	files = edit(files, 'sets/shared.json', (s) => {
		s.id = 'shared';
		s.title = 'Shared sorts';
		s.entities = Array.from({ length: 39 }, (_, k) => sampleEntity(900 + k));
		s.also = ['quicksort'];
	});
	files = edit(files, 'prompts/hard/h-shared.json', (p) => {
		p.id = 'h-shared';
		p.set = 'shared';
		p.track = 'languages';
		p.eggs = ['quicksort'];
		p.shown = { quicksort: { label: SHOWN_LABEL, line: SHOWN_LINE } };
	});
	return relevel(files);
}
