import { normalise } from '../../../src/core/match/normalise.ts';
import { membersOf } from '../pack.ts';
import {
	type Entity,
	type Prompt,
	type Tree,
	WHOLE_CHECK_TRACKS,
} from '../types.ts';
import type { Found } from './sets.ts';

const percent = (x: number) => Math.round(x * 100);

export function referenceProblems(tree: Tree, prompt: Prompt): Found[] {
	const found: Found[] = [];
	if (!tree.sets.some((s) => s.id === prompt.set)) {
		found.push({ at: 'set', message: `set ${prompt.set} does not exist` });
		return found;
	}
	const all = new Set(
		membersOf(tree, { ...prompt, only: null }).map((m) => m.id),
	);
	const members = new Set(membersOf(tree, prompt).map((m) => m.id));
	const need = (ids: string[], name: string, within: Set<string>) => {
		ids.forEach((id, i) => {
			if (!within.has(id)) {
				found.push({
					at: `${name}[${i}]`,
					message: `${id} is not a member of the set`,
				});
			}
		});
	};
	if (prompt.only !== null) need(prompt.only, 'only', all);
	need(prompt.eggs, 'eggs', members);
	need(prompt.picks, 'picks', members);
	need(prompt.exact, 'exact', members);
	need(
		prompt.overrides.map((o) => o.id),
		'overrides',
		members,
	);
	for (const id of Object.keys(prompt.extra)) {
		if (!members.has(id)) {
			found.push({
				at: `extra.${id}`,
				message: `${id} is not a member of the set`,
			});
		}
	}
	for (const [id, words] of Object.entries(prompt.shown)) {
		const member = members.has(id)
			? membersOf(tree, prompt).find((m) => m.id === id)
			: undefined;
		if (member === undefined) {
			found.push({
				at: `shown.${id}`,
				message: `${id} is not a member of the set`,
			});
		} else if (
			words.label !== undefined &&
			normalise(words.label).key === normalise(member.label).key
		) {
			found.push({
				at: `shown.${id}.label`,
				message: `${id}: the label is the entity's own; leave it out`,
			});
		}
	}
	const lists: [string, string[]][] = [
		['eggs', prompt.eggs],
		['picks', prompt.picks],
		['overrides', prompt.overrides.map((o) => o.id)],
	];
	lists.forEach(([a, first], x) => {
		for (const [b, second] of lists.slice(x + 1)) {
			first.forEach((id, i) => {
				if (second.includes(id)) {
					found.push({
						at: `${a}[${i}]`,
						message: `${id} is in both ${a} and ${b}`,
					});
				}
			});
		}
	});
	prompt.invalid.forEach((wrong, i) => {
		if (members.has(wrong.id)) {
			found.push({
				at: `invalid[${i}].id`,
				message: `${wrong.id} is a member, so it cannot be a known wrong answer`,
			});
		}
	});
	return found;
}

export function panelOnlyProblems(tree: Tree, prompt: Prompt): Found[] {
	const found: Found[] = [];
	const named = prompt.panelOnly;
	if (named.length === 0) return found;
	const members = new Set(membersOf(tree, prompt).map((m) => m.id));
	const known = tree.sets.some((s) => s.id === prompt.set);
	named.forEach((entry, i) => {
		if (known && !members.has(entry.id)) {
			found.push({
				at: `panelOnly[${i}]`,
				message: `panelOnly names ${entry.id}, which is not an answer of this prompt`,
			});
		}
		if (named.findIndex((x) => x.id === entry.id) !== i) {
			found.push({
				at: `panelOnly[${i}]`,
				message: `panelOnly names ${entry.id} twice`,
			});
		}
		const size = Array.from(entry.reason).length;
		if (size < 20 || size > 200) {
			found.push({
				at: `panelOnly[${i}].reason`,
				message: `panelOnly reason for ${entry.id} must be 20 to 200 characters`,
			});
		}
	});
	if (prompt.signals.length === 1 && prompt.signals[0] === 'panel') {
		found.push({
			at: 'panelOnly',
			message:
				'panelOnly names answers, but this prompt already ranks every answer on the panel alone',
		});
	}
	if (!prompt.signals.includes('panel')) {
		found.push({
			at: 'panelOnly',
			message: "panelOnly needs the panel among this prompt's signals",
		});
	}
	if (known && named.length * 3 > members.size) {
		found.push({
			at: 'panelOnly',
			message: `panelOnly names ${named.length} of ${members.size} answers; when most of a list is like that, rank the whole list on the panel alone`,
		});
	}
	return found;
}

export function lineKindProblems(tree: Tree, prompt: Prompt): Found[] {
	const found: Found[] = [];
	if (prompt.round === 'standard' && prompt.help === null) {
		found.push({ at: 'help', message: 'a standard prompt needs a help line' });
	}
	if (
		prompt.round === 'standard' &&
		prompt.help !== null &&
		!prompt.help.endsWith('.')
	) {
		found.push({
			at: 'help',
			message: 'a help line ends with a full stop',
		});
	}
	if (prompt.round === 'hard' && prompt.help !== null) {
		found.push({ at: 'help', message: 'a hard prompt has no help line' });
	}
	for (const m of membersOf(tree, prompt)) {
		if (
			prompt.round === 'standard' &&
			m.explain.standard === undefined &&
			prompt.shown[m.id]?.line === undefined
		) {
			found.push({ at: m.id, message: 'has no standard line' });
		}
		if (
			prompt.round === 'hard' &&
			m.explain.standard === undefined &&
			m.explain.hard === undefined
		) {
			found.push({ at: m.id, message: 'has no line' });
		}
	}
	return found;
}

export function linksProblems(tree: Tree, prompt: Prompt): Found[] {
	if (!prompt.signals.includes('links')) return [];
	const file = tree.signals.find((s) => s.set === prompt.set);
	if (file === undefined) return [];
	if (Object.values(file.entities).some((e) => e.links !== null)) return [];
	return [
		{
			at: 'signals',
			message:
				'signals lists links, but the signals file holds no count of links: run signals again',
		},
	];
}

export function sizeProblems(tree: Tree, prompt: Prompt): Found[] {
	const count = membersOf(tree, prompt).length;
	return count < 16
		? [{ at: '', message: `has ${count} members, at least 16 are needed` }]
		: [];
}

export function wrongAnswerProblems(tree: Tree, prompt: Prompt): Found[] {
	const set = tree.sets.find((s) => s.id === prompt.set);
	if (set === undefined || set.rule === 'registry') return [];
	return prompt.invalid.length < 5
		? [
				{
					at: 'invalid',
					message: `a prompt on this set needs at least 5 known wrong answers, has ${prompt.invalid.length}`,
				},
			]
		: [];
}

export function countryProblems(tree: Tree, prompt: Prompt): Found[] {
	if (!WHOLE_CHECK_TRACKS.includes(prompt.track)) return [];
	const members: Entity[] = membersOf(tree, prompt);
	const found: Found[] = [];
	const missing = members.filter((m) => m.facts.country === undefined);
	if (missing.length > 0) {
		const names = missing.slice(0, 5).map((m) => m.id);
		found.push({
			at: '',
			message: `${missing.length} members have no facts.country: ${names.join(', ')}${missing.length > 5 ? ', ...' : ''}`,
		});
	}
	if (prompt.flags.includes('country')) return found;
	const counts = new Map<string, number>();
	for (const m of members) {
		if (m.facts.country === undefined) continue;
		counts.set(m.facts.country, (counts.get(m.facts.country) ?? 0) + 1);
	}
	for (const [country, count] of counts) {
		if (count * 100 > 70 * members.length) {
			found.push({
				at: '',
				message: `${country} holds ${percent(count / members.length)}% of the members, more than 70%`,
			});
		}
	}
	return found;
}
