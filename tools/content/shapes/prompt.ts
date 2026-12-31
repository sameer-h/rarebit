import { ROUNDS, type Round } from '../../../src/core/types.ts';
import { WEIGHTS } from '../rarity.ts';
import {
	type Prompt,
	type Shown,
	SIGNALS,
	type SignalName,
	TRACKS,
} from '../types.ts';
import {
	atMost,
	bad,
	type Ctx,
	flag,
	idOf,
	isOf,
	isRec,
	item,
	keys,
	labelOf,
	limited,
	list,
	named,
	noRepeats,
	oneOf,
	orList,
	size,
	str,
	strings,
	sub,
	table,
	whole,
} from './kit.ts';

function promptText(c: Ctx, v: unknown, at: string): string {
	if (v === undefined) return '';
	if (typeof v !== 'string' || !/^Name an? \S/.test(v)) {
		bad(c, at, 'must start with "Name a" or "Name an" and a word');
		return '';
	}
	if (size(v) > 84) bad(c, at, 'must be at most 84 characters');
	return v;
}

function invalidOf(c: Ctx, v: unknown, at: string): Prompt['invalid'][number] {
	const o = keys(c, v, at, ['id', 'forms', 'reason', 'duringPlay']);
	return {
		id: idOf(c, o.id, sub(at, 'id')),
		forms: list(c, o.forms, sub(at, 'forms'), str, 1),
		reason: limited(140)(c, o.reason, sub(at, 'reason')),
		duringPlay: flag(c, o.duringPlay, sub(at, 'duringPlay')),
	};
}

function overrideOf(
	c: Ctx,
	v: unknown,
	at: string,
): Prompt['overrides'][number] {
	const o = keys(c, v, at, ['id', 'level', 'reason']);
	return {
		id: idOf(c, o.id, sub(at, 'id')),
		level: whole(1, 7)(c, o.level, sub(at, 'level')),
		reason: str(c, o.reason, sub(at, 'reason')),
	};
}

function panelOnlyOf(
	c: Ctx,
	v: unknown,
	at: string,
): Prompt['panelOnly'][number] {
	const o = keys(c, v, at, ['id', 'reason']);
	return {
		id: idOf(c, o.id, sub(at, 'id')),
		reason: str(c, o.reason, sub(at, 'reason')),
	};
}

function shownOf(c: Ctx, v: unknown, at: string): Shown {
	const o = keys(c, v, at, [], ['label', 'line']);
	const shown: Shown = {};
	if (o.label !== undefined)
		shown.label = labelOf(c, o.label, sub(at, 'label'));
	if (o.line !== undefined) shown.line = str(c, o.line, sub(at, 'line'));
	if (isRec(v) && o.label === undefined && o.line === undefined) {
		bad(c, at, 'needs a label or a line');
	}
	return shown;
}

export function prompt(
	c: Ctx,
	v: unknown,
	name: string,
	folder: string,
): Prompt {
	const o = keys(
		c,
		v,
		'',
		[
			'id',
			'round',
			'track',
			'text',
			'scope',
			'set',
			'only',
			'help',
			'affixes',
			'typos',
			'exact',
			'extra',
			'blocked',
			'invalid',
			'eggs',
			'picks',
			'overrides',
			'signals',
			'flags',
			'revision',
			'status',
		],
		['panelOnly', 'shown'],
	);
	const round: Round = oneOf(ROUNDS as readonly [Round, ...Round[]])(
		c,
		o.round,
		'round',
	);
	if (isOf(ROUNDS, o.round) && o.round !== folder) {
		bad(c, 'round', `must match its folder (${folder})`);
	}
	const track = str(c, o.track, 'track');
	if (
		isOf(ROUNDS, o.round) &&
		track !== '' &&
		!TRACKS[o.round].includes(track)
	) {
		bad(
			c,
			'track',
			`must be one of the ${o.round} tracks: ${orList(TRACKS[o.round])}`,
		);
	}
	const invalid = list(c, o.invalid, 'invalid', invalidOf);
	noRepeats(
		c,
		invalid.map((x) => x.id),
		(i) => `invalid[${i}].id`,
	);
	const eggs = strings(c, o.eggs, 'eggs');
	atMost(c, eggs, 'eggs', 3);
	const picks = strings(c, o.picks, 'picks');
	atMost(c, picks, 'picks', 3);
	const signals = list(
		c,
		o.signals,
		'signals',
		oneOf(SIGNALS as readonly [SignalName, ...SignalName[]]),
		1,
	);
	noRepeats(c, signals, (i) => item('signals', i));
	if (signals.length > 0 && !signals.includes('panel'))
		bad(c, 'signals', 'must include panel');
	if (signals.includes('so') && signals.includes('links'))
		bad(
			c,
			'signals',
			"signals lists both so and links; a prompt uses one count from its subject's own community",
		);
	if (isOf(ROUNDS, o.round)) {
		const weights = WEIGHTS[o.round];
		signals.forEach((name, i) => {
			if (weights[name] === 0)
				bad(
					c,
					item('signals', i),
					`${name} has no weight in the ${o.round} round`,
				);
		});
	}
	return {
		id: named(c, o.id, 'id', name),
		round,
		track,
		text: promptText(c, o.text, 'text'),
		scope: str(c, o.scope, 'scope'),
		set: idOf(c, o.set, 'set'),
		only: o.only === null ? null : strings(c, o.only, 'only'),
		help: o.help === null ? null : limited(84)(c, o.help, 'help'),
		affixes: strings(c, o.affixes, 'affixes'),
		typos: flag(c, o.typos, 'typos'),
		exact: strings(c, o.exact, 'exact'),
		extra: table(c, o.extra, 'extra', (c2, x, at) =>
			list(c2, x, at, labelOf, 1),
		),
		shown: table(c, o.shown, 'shown', shownOf),
		blocked: strings(c, o.blocked, 'blocked'),
		invalid,
		eggs,
		picks,
		overrides: list(c, o.overrides, 'overrides', overrideOf),
		panelOnly:
			o.panelOnly === undefined
				? []
				: list(c, o.panelOnly, 'panelOnly', panelOnlyOf),
		signals,
		flags: list(c, o.flags, 'flags', oneOf(['country', 'plain-names'])),
		revision: whole(1)(c, o.revision, 'revision'),
		status: oneOf(['draft', 'ready', 'retired'])(c, o.status, 'status'),
	};
}
