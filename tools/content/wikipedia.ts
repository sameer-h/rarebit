import type { Http } from './http.ts';
import { field, isObject, parse } from './json.ts';
import { textFromPage } from './pagetext.ts';
import {
	infoboxOf,
	type ListBlock,
	listsOf,
	type Table,
	tablesOf,
} from './tables.ts';

export type Wiki = 'en' | 'esolang';
export const WIKIS: Wiki[] = ['en', 'esolang'];
export const APIS: Record<Wiki, string> = {
	en: 'https://en.wikipedia.org/w/api.php',
	esolang: 'https://esolangs.org/w/api.php',
};
const API = APIS.en;

export async function summary(
	http: Http,
	title: string,
): Promise<{ title: string; extract: string; item: string | null } | null> {
	const text = await http.get(
		`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.replaceAll(' ', '_'))}`,
	);
	if (text === null) return null;
	const parsed = parse(text);
	const name = field(parsed, 'title');
	const extract = field(parsed, 'extract');
	const item = field(parsed, 'wikibase_item');
	if (typeof name !== 'string' || typeof extract !== 'string') return null;
	return { title: name, extract, item: typeof item === 'string' ? item : null };
}

export const articleUrl = (title: string): string =>
	`${API}?action=query&format=json&formatversion=2&prop=extracts%7Cpageprops&ppprop=wikibase_item&explaintext=1&exsectionformat=wiki&redirects=1&titles=${encodeURIComponent(title)}`;

export async function articleText(
	http: Http,
	title: string,
	wiki: Wiki = 'en',
): Promise<{ title: string; text: string; item: string | null } | null> {
	if (wiki !== 'en') {
		const reply = await http.get(tablesUrl(title, wiki));
		if (reply === null) return null;
		const parsed = parse(reply);
		const html = field(field(parsed, 'parse'), 'text');
		const name = field(field(parsed, 'parse'), 'title');
		if (typeof html !== 'string' || typeof name !== 'string') return null;
		return { title: name, text: textFromPage(html), item: null };
	}
	const reply = await http.get(articleUrl(title));
	if (reply === null) return null;
	const pages = field(field(parse(reply), 'query'), 'pages');
	const page: unknown = Array.isArray(pages) ? pages[0] : undefined;
	if (!isObject(page) || field(page, 'missing') === true) return null;
	const name = field(page, 'title');
	const text = field(page, 'extract');
	if (typeof name !== 'string' || typeof text !== 'string') return null;
	const item = field(field(page, 'pageprops'), 'wikibase_item');
	return { title: name, text, item: typeof item === 'string' ? item : null };
}

export const tablesUrl = (title: string, wiki: Wiki = 'en'): string =>
	`${APIS[wiki]}?action=parse&format=json&formatversion=2&prop=text&redirects=1&page=${encodeURIComponent(title)}`;

export interface ArticleParts {
	tables: Table[];
	lists: ListBlock[];
	infobox: string[] | null;
}

export async function articleParts(
	http: Http,
	title: string,
	wiki: Wiki = 'en',
): Promise<ArticleParts | undefined> {
	const reply = await http.get(tablesUrl(title, wiki));
	if (reply === null) return undefined;
	const parsed = parse(reply);
	if (isObject(field(parsed, 'error'))) return undefined;
	const html = field(field(parsed, 'parse'), 'text');
	if (typeof html !== 'string') return undefined;
	return {
		tables: tablesOf(html),
		lists: listsOf(html),
		infobox: infoboxOf(html),
	};
}

export async function articleTables(
	http: Http,
	title: string,
	wiki: Wiki = 'en',
): Promise<Table[] | undefined> {
	return (await articleParts(http, title, wiki))?.tables;
}

export async function articleLists(
	http: Http,
	title: string,
	wiki: Wiki = 'en',
): Promise<ListBlock[] | undefined> {
	return (await articleParts(http, title, wiki))?.lists;
}

async function listAll<T>(
	http: Http,
	base: string,
	read: (reply: unknown) => T[],
): Promise<T[]> {
	const found: T[] = [];
	let extra = '';
	for (;;) {
		const text = await http.get(base + extra);
		if (text === null) return found;
		const reply = parse(text);
		found.push(...read(reply));
		const next = field(reply, 'continue');
		if (!isObject(next)) return found;
		const parts = Object.entries(next).flatMap(([key, value]) =>
			typeof value === 'string'
				? [`${encodeURIComponent(key)}=${encodeURIComponent(value)}`]
				: [],
		);
		if (parts.length === 0) return found;
		extra = `&${parts.join('&')}`;
	}
}

function titlesOf(list: unknown): string[] {
	if (!Array.isArray(list)) return [];
	return list.flatMap((entry) => {
		const title = field(entry, 'title');
		return typeof title === 'string' ? [title] : [];
	});
}

const CATEGORY = 'Category:';

export async function categoryMembers(
	http: Http,
	category: string,
	wiki: Wiki = 'en',
): Promise<{ pages: string[]; subcategories: string[] }> {
	const members = await listAll(
		http,
		`${APIS[wiki]}?action=query&format=json&formatversion=2&list=categorymembers&cmtitle=${encodeURIComponent(`${CATEGORY}${category}`)}&cmnamespace=0%7C14&cmlimit=500`,
		(reply) => {
			const list = field(field(reply, 'query'), 'categorymembers');
			if (!Array.isArray(list)) return [];
			return list.flatMap((entry) => {
				const title = field(entry, 'title');
				const ns = field(entry, 'ns');
				return typeof title === 'string' && typeof ns === 'number'
					? [{ title, ns }]
					: [];
			});
		},
	);
	return {
		pages: members.filter((m) => m.ns === 0).map((m) => m.title),
		subcategories: members
			.filter((m) => m.ns === 14)
			.map((m) =>
				m.title.startsWith(CATEGORY) ? m.title.slice(CATEGORY.length) : m.title,
			),
	};
}

export function pageLinks(http: Http, title: string): Promise<string[]> {
	return listAll(
		http,
		`${API}?action=query&format=json&formatversion=2&prop=links&redirects=1&titles=${encodeURIComponent(title)}&pllimit=500&plnamespace=0`,
		(reply) => {
			const pages = field(field(reply, 'query'), 'pages');
			return Array.isArray(pages)
				? pages.flatMap((page) => titlesOf(field(page, 'links')))
				: [];
		},
	);
}
