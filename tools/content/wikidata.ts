import type { Http } from './http.ts';
import { field, isObject, parse, str } from './json.ts';

export interface WdItem {
	id: string;
	redirect: string | null;
	label: string | null;
	description: string | null;
	aliases: string[];
	langs: number;
	wiki: string | null;
}

const NOT_EDITIONS = new Set([
	'commonswiki',
	'specieswiki',
	'metawiki',
	'wikidatawiki',
	'sourceswiki',
	'mediawikiwiki',
	'incubatorwiki',
	'foundationwiki',
	'outreachwiki',
	'wikimaniawiki',
	'wikifunctionswiki',
]);

const API = 'https://www.wikidata.org/w/api.php';
const ENTITY = 'http://www.wikidata.org/entity/';
const BATCH = 50;

export function isEdition(site: string): boolean {
	return site.endsWith('wiki') && !NOT_EDITIONS.has(site);
}

function readItem(id: string, entity: Record<string, unknown>): WdItem | null {
	if (Object.hasOwn(entity, 'missing')) return null;
	const own = str(entity.id);
	const aliases: string[] = [];
	const list = field(entity.aliases, 'en');
	if (Array.isArray(list))
		for (const alias of list) {
			const value = str(field(alias, 'value'));
			if (value !== null) aliases.push(value);
		}
	const sitelinks = isObject(entity.sitelinks) ? entity.sitelinks : {};
	return {
		id,
		redirect: own !== null && own !== id ? own : null,
		label: str(field(field(entity.labels, 'en'), 'value')),
		description: str(field(field(entity.descriptions, 'en'), 'value')),
		aliases,
		langs: Object.keys(sitelinks).filter(isEdition).length,
		wiki: str(field(field(sitelinks, 'enwiki'), 'title')),
	};
}

export function parseItems(text: string): WdItem[] {
	const entities = field(parse(text), 'entities');
	if (!isObject(entities)) return [];
	const found: WdItem[] = [];
	for (const [id, entity] of Object.entries(entities)) {
		const item = isObject(entity) ? readItem(id, entity) : null;
		if (item !== null) found.push(item);
	}
	return found;
}

export function itemsUrl(ids: string[]): string {
	return `${API}?action=wbgetentities&format=json&formatversion=2&props=labels%7Cdescriptions%7Caliases%7Csitelinks&languages=en&ids=${ids.join('%7C')}`;
}

function readError(
	text: string,
): { code: string; info: string; id: string | null } | null {
	const error = field(parse(text), 'error');
	if (!isObject(error)) return null;
	return {
		code: str(error.code) ?? 'unknown',
		info: str(error.info) ?? '',
		id: str(error.id),
	};
}

async function batchItems(http: Http, asked: string[]): Promise<WdItem[]> {
	let ids = asked;
	while (ids.length > 0) {
		const text = await http.get(itemsUrl(ids));
		if (text === null) return [];
		const error = readError(text);
		if (error === null) return parseItems(text);
		if (error.code !== 'no-such-entity')
			throw new Error(`Wikidata error ${error.code}: ${error.info}`);
		const gone = error.id;
		if (gone === null || !ids.includes(gone))
			throw new Error(`Wikidata error ${error.code}: ${error.info}`);
		ids = ids.filter((id) => id !== gone);
	}
	return [];
}

export async function items(http: Http, ids: string[]): Promise<WdItem[]> {
	const found: WdItem[] = [];
	for (let start = 0; start < ids.length; start += BATCH) {
		const batch = ids.slice(start, start + BATCH);
		const byId = new Map<string, WdItem>();
		for (const item of await batchItems(http, batch)) byId.set(item.id, item);
		for (const id of batch) {
			const item = byId.get(id);
			if (item !== undefined) found.push(item);
		}
	}
	return found;
}

export function parseRows(text: string): Record<string, string>[] {
	const bindings = field(field(parse(text), 'results'), 'bindings');
	if (!Array.isArray(bindings)) return [];
	const rows: Record<string, string>[] = [];
	for (const binding of bindings) {
		if (!isObject(binding)) continue;
		const row: Record<string, string> = {};
		for (const [name, cell] of Object.entries(binding)) {
			const value = str(field(cell, 'value'));
			if (value === null) continue;
			row[name] = value.startsWith(ENTITY) ? value.slice(ENTITY.length) : value;
		}
		rows.push(row);
	}
	return rows;
}

export async function sparql(
	http: Http,
	query: string,
): Promise<Record<string, string>[]> {
	const text = await http.post(
		'https://query.wikidata.org/sparql',
		`format=json&query=${encodeURIComponent(query)}`,
		'application/x-www-form-urlencoded',
	);
	return text === null ? [] : parseRows(text);
}

export async function search(
	http: Http,
	text: string,
): Promise<{ id: string; label: string; description: string }[]> {
	const reply = await http.get(
		`${API}?action=wbsearchentities&format=json&language=en&uselang=en&type=item&limit=5&search=${encodeURIComponent(text)}`,
	);
	if (reply === null) return [];
	const list = field(parse(reply), 'search');
	if (!Array.isArray(list)) return [];
	const found: { id: string; label: string; description: string }[] = [];
	for (const entry of list) {
		const id = str(field(entry, 'id'));
		if (id === null) continue;
		found.push({
			id,
			label: str(field(entry, 'label')) ?? '',
			description: str(field(entry, 'description')) ?? '',
		});
	}
	return found;
}
