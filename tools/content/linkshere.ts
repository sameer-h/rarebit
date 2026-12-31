import type { Http } from './http.ts';
import { field, isObject, parse } from './json.ts';

const API = 'https://esolangs.org/w/api.php';
export const LINKS_CAP = 5000;

export const linksUrl = (title: string, more?: string): string =>
	`${API}?action=query&format=json&formatversion=2&prop=linkshere&lhprop=pageid&lhnamespace=0&lhlimit=500&redirects=1&titles=${encodeURIComponent(title)}${more === undefined ? '' : `&lhcontinue=${encodeURIComponent(more)}`}`;

export async function linkCount(
	http: Http,
	title: string,
): Promise<number | null> {
	let count = 0;
	let more: string | undefined;
	do {
		const reply = await http.get(linksUrl(title, more));
		if (reply === null) return null;
		const parsed = parse(reply);
		const pages = field(field(parsed, 'query'), 'pages');
		const page: unknown = Array.isArray(pages) ? pages[0] : undefined;
		if (!isObject(page) || field(page, 'missing') === true) return null;
		const here = field(page, 'linkshere');
		if (Array.isArray(here)) count += here.length;
		const next = field(field(parsed, 'continue'), 'lhcontinue');
		more = typeof next === 'string' ? next : undefined;
	} while (more !== undefined && count < LINKS_CAP);
	return Math.min(count, LINKS_CAP);
}
