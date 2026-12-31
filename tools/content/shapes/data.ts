import type {
	CheckFile,
	DayEntry,
	DaysFile,
	PanelFile,
	PanelRun,
	RarityFile,
	RarityRow,
	SignalsFile,
	SimFile,
} from '../types.ts';
import { SIGNALS } from '../types.ts';
import {
	atMost,
	bad,
	type Check,
	type Ctx,
	date,
	ID,
	idOf,
	keys,
	list,
	matching,
	month,
	named,
	noRepeats,
	num,
	oneOf,
	size,
	str,
	strings,
	sub,
	table,
	whole,
} from './kit.ts';

export function signalsFile(c: Ctx, v: unknown, name: string): SignalsFile {
	const o = keys(c, v, '', ['set', 'window', 'fetched', 'entities']);
	const w = keys(c, o.window, 'window', ['from', 'to']);
	const reading: Check<number | null> = (c2, x, at) =>
		x === null ? null : num(0)(c2, x, at);
	return {
		set: named(c, o.set, 'set', name),
		window: {
			from: month(c, w.from, 'window.from'),
			to: month(c, w.to, 'window.to'),
		},
		fetched: date(c, o.fetched, 'fetched'),
		entities: table(c, o.entities, 'entities', (c2, x, at) => {
			const e = keys(c2, x, at, ['views', 'langs', 'so'], ['links']);
			return {
				views: reading(c2, e.views, sub(at, 'views')),
				langs: reading(c2, e.langs, sub(at, 'langs')),
				so: reading(c2, e.so, sub(at, 'so')),
				links:
					e.links === undefined ? null : reading(c2, e.links, sub(at, 'links')),
			};
		}),
	};
}

function panelRun(c: Ctx, v: unknown, at: string): PanelRun {
	const o = keys(c, v, at, ['run', 'seed', 'crowd', 'familiarity', 'picks']);
	const crowdAt = sub(at, 'crowd');
	const before = c.problems.length;
	const crowd = table(c, o.crowd, crowdAt, whole(0));
	const total = Object.values(crowd).reduce((a, b) => a + b, 0);
	if (c.problems.length === before && o.crowd !== undefined && total !== 100) {
		bad(c, crowdAt, 'must add up to 100');
	}
	const picks = strings(c, o.picks, sub(at, 'picks'));
	atMost(c, picks, sub(at, 'picks'), 3);
	return {
		run: whole(1, 5)(c, o.run, sub(at, 'run')),
		seed: whole()(c, o.seed, sub(at, 'seed')),
		crowd,
		familiarity: table(c, o.familiarity, sub(at, 'familiarity'), whole(0, 4)),
		picks,
	};
}

export function panelFile(c: Ctx, v: unknown, name: string): PanelFile {
	const o = keys(c, v, '', ['prompt', 'revision', 'runs']);
	const runs = list(c, o.runs, 'runs', panelRun);
	noRepeats(
		c,
		runs.map((r) => String(r.run)),
		(i) => `runs[${i}].run`,
	);
	return {
		prompt: named(c, o.prompt, 'prompt', name),
		revision: whole(1)(c, o.revision, 'revision'),
		runs,
	};
}

function rarityRow(c: Ctx, v: unknown, at: string): RarityRow {
	const o = keys(c, v, at, [
		'id',
		'signals',
		'composite',
		'rank',
		'share',
		'auto',
		'flags',
		'level',
	]);
	const signalsAt = sub(at, 'signals');
	const s = keys(c, o.signals, signalsAt, [], SIGNALS);
	const signals: RarityRow['signals'] = {};
	for (const name of SIGNALS) {
		if (s[name] !== undefined)
			signals[name] = num(0)(c, s[name], sub(signalsAt, name));
	}
	return {
		id: idOf(c, o.id, sub(at, 'id')),
		signals,
		composite: num(0, 1)(c, o.composite, sub(at, 'composite')),
		rank: whole(0)(c, o.rank, sub(at, 'rank')),
		share: num(0, 1)(c, o.share, sub(at, 'share')),
		auto: whole(1, 7)(c, o.auto, sub(at, 'auto')),
		flags: list(c, o.flags, sub(at, 'flags'), oneOf(['pick?'])),
		level: whole(1, 8)(c, o.level, sub(at, 'level')),
	};
}

export function rarityFile(c: Ctx, v: unknown, name: string): RarityFile {
	const o = keys(c, v, '', ['prompt', 'revision', 'answers']);
	return {
		prompt: named(c, o.prompt, 'prompt', name),
		revision: whole(1)(c, o.revision, 'revision'),
		answers: list(c, o.answers, 'answers', rarityRow),
	};
}

export function simFile(c: Ctx, v: unknown, name: string): SimFile {
	const o = keys(c, v, '', ['prompt', 'inputs', 'reviewed']);
	const input: Check<string> = (c2, x, at) => {
		if (typeof x === 'string' && size(x) <= 80) return x;
		bad(c2, at, 'must be text of at most 80 characters');
		return '';
	};
	return {
		prompt: named(c, o.prompt, 'prompt', name),
		inputs: list(c, o.inputs, 'inputs', input),
		reviewed: table(c, o.reviewed, 'reviewed', str, false),
	};
}

export function checkFile(c: Ctx, v: unknown, name: string): CheckFile {
	const o = keys(c, v, '', ['set', 'date', 'checked']);
	return {
		set: named(c, o.set, 'set', name),
		date: date(c, o.date, 'date'),
		checked: table(
			c,
			o.checked,
			'checked',
			(c2, x, at) => {
				const key = at.slice('checked.'.length);
				const parts = key.split('@');
				if (parts.length > 2 || !parts.every((part) => ID.test(part))) {
					bad(
						c2,
						at,
						'the key must be an id, or an id and a prompt id joined by @',
					);
				}
				return matching(
					/^[0-9a-f]{12}$/,
					'must be 12 characters, 0 to 9 and a to f',
				)(c2, x, at);
			},
			false,
		),
	};
}

export function daysFile(c: Ctx, v: unknown): DaysFile {
	const o = keys(c, v, '', ['batches']);
	const six: Check<string[]> = (c2, x, at) => {
		const ids = list(c2, x, at, idOf);
		if (Array.isArray(x) && ids.length !== 6)
			bad(c2, at, 'must hold exactly 6 ids');
		return ids;
	};
	const day: Check<DayEntry> = (c2, x, at) => {
		const d = keys(c2, x, at, ['id', 'standard', 'hard']);
		return {
			id: idOf(c2, d.id, sub(at, 'id')),
			standard: six(c2, d.standard, sub(at, 'standard')),
			hard: six(c2, d.hard, sub(at, 'hard')),
		};
	};
	const batches = list(
		c,
		o.batches,
		'batches',
		(c2, x, at) => {
			const b = keys(c2, x, at, ['from', 'days']);
			return {
				from: date(c2, b.from, sub(at, 'from')),
				days: list(c2, b.days, sub(at, 'days'), day, 1),
			};
		},
		1,
	);
	batches.forEach((b, i) => {
		const before = batches[i - 1]?.from ?? '';
		if (b.from !== '' && b.from <= before)
			bad(c, `batches[${i}].from`, 'must be later than the batch before it');
	});
	const placed = batches.flatMap((b, i) =>
		b.days.map((d, k) => ({ id: d.id, at: `batches[${i}].days[${k}].id` })),
	);
	noRepeats(
		c,
		placed.map((d) => d.id),
		(i) => placed[i]?.at ?? 'batches',
	);
	return { batches };
}
