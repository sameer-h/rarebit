import type { Http } from './http.ts';
import { field, parse } from './json.ts';
import { textOf } from './tables.ts';
import { APIS, type Wiki } from './wikipedia.ts';

export interface TextHit {
	title: string;
	snippet: string;
}

export const searchUrl = (words: string, wiki: Wiki = 'en'): string =>
	`${APIS[wiki]}?action=query&format=json&formatversion=2&list=search&srsearch=${encodeURIComponent(words)}&srnamespace=0&srlimit=20&srprop=snippet`;

export async function textSearch(
	http: Http,
	words: string,
	wiki: Wiki = 'en',
): Promise<TextHit[]> {
	const reply = await http.get(searchUrl(words, wiki));
	if (reply === null) return [];
	const list = field(field(parse(reply), 'query'), 'search');
	if (!Array.isArray(list)) return [];
	return list.flatMap((entry) => {
		const title = field(entry, 'title');
		const snippet = field(entry, 'snippet');
		return typeof title === 'string' && typeof snippet === 'string'
			? [{ title, snippet: textOf(snippet) }]
			: [];
	});
}
