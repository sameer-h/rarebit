import type { Http } from '../http.ts';
import { linkCount } from '../linkshere.ts';
import { views, window12 } from '../pageviews.ts';
import { loadTree } from '../shape.ts';
import { tagCounts } from '../stackexchange.ts';
import type { Entity, SignalsFile } from '../types.ts';
import { items, type WdItem } from '../wikidata.ts';
import { summary } from '../wikipedia.ts';
import { fail, type Out, setMembers, spaced, writeWhole } from './shared.ts';

export async function signals(
	dir: string,
	set: string,
	http: Http,
	today: string,
	sleep: (ms: number) => Promise<void>,
): Promise<Out> {
	const { tree } = loadTree(dir);
	const members = setMembers(tree, set);
	if (members === null) return fail(`no such set: ${set}`);
	const wanted = [
		...new Set(
			members.flatMap((m) => (m.wikidata === null ? [] : [m.wikidata])),
		),
	];
	const byItem = new Map<string, WdItem>(
		(await items(http, wanted)).map((i) => [i.id, i]),
	);
	const itemOf = (e: Entity): WdItem | undefined =>
		e.wikidata === null ? undefined : byItem.get(e.wikidata);
	const stop: string[] = [];
	for (const e of members) {
		const item = itemOf(e);
		if (item?.redirect != null) {
			stop.push(
				`${e.id}: item ${item.id} has been merged into ${item.redirect}; use the new id`,
			);
		}
	}
	for (const e of members) {
		const given = e.lookup.wiki;
		if (given === undefined) continue;
		const found = await summary(http, given);
		if (found === null) {
			stop.push(`${e.id}: lookup.wiki "${given}" has no article`);
		} else if (spaced(found.title) !== spaced(given)) {
			stop.push(
				`${e.id}: lookup.wiki "${given}" is not the article's own title; use "${found.title}"`,
			);
		}
	}
	const links = new Map<string, number>();
	for (const e of members) {
		const given = e.lookup.esolang;
		if (given === undefined) continue;
		const found = await linkCount(http, given);
		if (found === null) {
			stop.push(`${e.id}: lookup.esolang "${given}" has no page`);
		} else {
			links.set(e.id, found);
		}
	}
	if (stop.length > 0) return fail(...stop);
	const window = window12(today);
	const tags = members.flatMap((m) =>
		m.lookup.so === undefined ? [] : [m.lookup.so],
	);
	const counts = await tagCounts(http, tags, sleep);
	const entities: SignalsFile['entities'] = {};
	for (const e of members) {
		const item = itemOf(e);
		const title = e.lookup.wiki ?? item?.wiki ?? null;
		entities[e.id] = {
			langs: item === undefined ? null : item.langs,
			views: title === null ? null : await views(http, title, window),
			so:
				e.lookup.so === undefined
					? null
					: (counts.get(e.lookup.so.toLowerCase()) ?? 0),
			links: links.get(e.id) ?? null,
		};
	}
	const file: SignalsFile = { set, window, fetched: today, entities };
	writeWhole(dir, `signals/${set}.json`, file);
	const all = Object.entries(entities);
	const count = (key: 'langs' | 'views' | 'so' | 'links'): string =>
		`${key} for ${all.filter(([, v]) => v[key] !== null).length} of ${all.length}`;
	const users = tree.prompts.filter((p) => p.set === set);
	const useSo =
		users.length === 0 || users.some((p) => p.signals.includes('so'));
	const keys = [
		'langs',
		'views',
		...(useSo ? (['so'] as const) : []),
		...(members.some((m) => m.lookup.esolang !== undefined)
			? (['links'] as const)
			: []),
	] as const;
	const lines = keys.map(count);
	for (const key of keys) {
		const gone = all.filter(([, v]) => v[key] === null).map(([id]) => id);
		if (gone.length > 10) lines.push(`no ${key} for ${gone.length} entities`);
		else if (gone.length > 0) lines.push(`no ${key}: ${gone.join(', ')}`);
	}
	const unknown = members.flatMap((e) =>
		e.lookup.so !== undefined && !counts.has(e.lookup.so.toLowerCase())
			? [`${e.id} ("${e.lookup.so}")`]
			: [],
	);
	if (useSo && unknown.length > 0) {
		lines.push(`no such Stack Overflow tag: ${unknown.join(', ')}`);
	}
	const none = all
		.filter(
			([, v]) =>
				v.langs === null &&
				v.views === null &&
				v.so === null &&
				v.links === null,
		)
		.map(([id]) => id);
	if (none.length > 0) lines.push(`no signal at all: ${none.join(', ')}`);
	return { lines, ok: true };
}
