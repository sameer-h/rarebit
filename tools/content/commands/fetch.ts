import { readFileSync } from 'node:fs';
import type { Http } from '../http.ts';
import { views, window12 } from '../pageviews.ts';
import { holdsAll, passagesWith } from '../passages.ts';
import { tagCounts } from '../stackexchange.ts';
import { textSearch } from '../textsearch.ts';
import { items, search, sparql } from '../wikidata.ts';
import {
	articleLists,
	articleParts,
	articleTables,
	articleText,
	categoryMembers,
	pageLinks,
	summary,
	WIKIS,
	type Wiki,
} from '../wikipedia.ts';

const noArticle = (title: string, wiki: Wiki = 'en') => ({
	out: null,
	error:
		wiki === 'en'
			? `no article titled "${title}" on English Wikipedia: check the spelling, or look for it with: fetch.ts search <text>`
			: `no article titled "${title}" on the Esolang wiki: check the spelling`,
});

const WIKI_COMMANDS = [
	'article',
	'find',
	'text',
	'lists',
	'tables',
	'category',
];

const USAGE = [
	'search <text>',
	'items <Q…>',
	'sparql <file.rq>',
	'views <title…>',
	'tags <name…>',
	'summary <title>',
	'category <name>',
	'links <title>',
	'article "<title>"',
	'find "<title>" <term…>',
	'text "<words>"',
	'tables "<title>" [term…]',
	'lists "<title>" [term…]',
	'infobox "<title>"',
];

const FROM_LINE =
	'--from esolang  (first, after article, find, text, lists, tables or category: read the Esolang wiki, a source for esoteric languages only)';

export const fetchUsage = (): string[] => [...USAGE, FROM_LINE];

export const isFetchCommand = (name: string): boolean =>
	USAGE.some((line) => line.split(' ')[0] === name);

export async function fetchCommand(
	http: Http,
	command: string,
	given: string[],
): Promise<{ out: unknown; error: string | null } | undefined> {
	let args = given;
	let wiki: Wiki = 'en';
	if (WIKI_COMMANDS.includes(command)) {
		if (given[0] === '--from') {
			const name = given[1];
			if (name === undefined) return undefined;
			if (!(WIKIS as string[]).includes(name)) {
				return {
					out: null,
					error: `unknown wiki "${name}": the wikis are ${WIKIS.join(' and ')}`,
				};
			}
			wiki = name as Wiki;
			args = given.slice(2);
		}
		if (args.includes('--from')) return undefined;
	}
	const first = args[0] ?? '';
	const named = args.join(' ');
	const ok = (out: unknown) => ({ out, error: null });
	switch (command) {
		case 'search':
			return ok(await search(http, named));
		case 'items':
			return ok(await items(http, args.map(encodeURIComponent)));
		case 'sparql':
			return ok(await sparql(http, readFileSync(first, 'utf8')));
		case 'views': {
			const window = window12(new Date().toISOString().slice(0, 10));
			const out: Record<string, number | null> = {};
			for (const title of args) out[title] = await views(http, title, window);
			return ok(out);
		}
		case 'tags': {
			const counts = await tagCounts(
				http,
				args,
				(ms) => new Promise((r) => setTimeout(r, ms)),
			);
			const names = [...new Set(args.map((a) => a.toLowerCase()))].sort();
			return ok(
				Object.fromEntries(names.map((n) => [n, counts.get(n) ?? null])),
			);
		}
		case 'summary': {
			const found = await summary(http, named);
			return found !== null ? ok(found) : noArticle(named, wiki);
		}
		case 'article': {
			const found = await articleText(http, named, wiki);
			if (found === null) return noArticle(named, wiki);
			return ok(`${found.title}\n\n${found.text}`);
		}
		case 'find': {
			const terms = args.slice(1);
			if (terms.length === 0) return undefined;
			const found = await articleText(http, first, wiki);
			if (found === null) return noArticle(first, wiki);
			const passages = passagesWith(found.text, terms);
			const holds = (text: string) => holdsAll(text, terms);
			const parts = await articleParts(http, first, wiki);
			const extra: string[] = [];
			for (const list of parts?.lists ?? []) {
				for (const item of list.items.filter(holds)) {
					extra.push(
						list.heading === ''
							? `list: ${item}`
							: `list under "${list.heading}": ${item}`,
					);
				}
			}
			for (const [i, table] of (parts?.tables ?? []).entries()) {
				for (const row of table.rows.filter((r) => holds(r.join(' | ')))) {
					extra.push(`table ${i + 1}: ${row.join(' | ')}`);
				}
			}
			for (const row of (parts?.infobox ?? []).filter(holds)) {
				extra.push(`infobox: ${row}`);
			}
			if (passages.length === 0 && extra.length === 0) {
				return {
					out: null,
					error: `no paragraph, list item, table row or infobox row of "${found.title}" contains all of: ${terms.join(', ')} (a term matches whole words only)`,
				};
			}
			const shown = passages.map(
				(p) => `[${p.heading === '' ? 'opening' : p.heading}]\n${p.text}`,
			);
			if (extra.length > 0) shown.push(extra.join('\n'));
			return ok(shown.join('\n\n'));
		}
		case 'text': {
			if (args.length === 0) return undefined;
			const hits = await textSearch(http, named, wiki);
			if (hits.length === 0) {
				return { out: null, error: `no article's text matches "${named}"` };
			}
			return ok(hits.map((h) => `${h.title}: ${h.snippet}`).join('\n'));
		}
		case 'tables': {
			if (args.length === 0) return undefined;
			const terms = args.slice(1).map((t) => t.toLowerCase());
			const tables = await articleTables(http, first, wiki);
			if (tables === undefined) return noArticle(first, wiki);
			if (tables.length === 0) {
				return { out: null, error: `no tables in "${first}"` };
			}
			const holds = (row: string[]) =>
				terms.every((t) => row.join(' | ').toLowerCase().includes(t));
			const out: string[] = [];
			for (const [i, table] of tables.entries()) {
				if (terms.length > 0 && !table.rows.some(holds)) continue;
				const heading = `table ${i + 1} of ${tables.length}${table.caption === '' ? '' : `: ${table.caption}`} (${table.rows.length} rows)`;
				const shown = table.rows.filter(
					(row, at) => terms.length === 0 || at === 0 || holds(row),
				);
				out.push(heading, ...shown.map((row) => `  ${row.join(' | ')}`));
			}
			if (out.length === 0) {
				return {
					out: null,
					error: `no row with ${args.slice(1).join(' ')} in the tables of "${first}"`,
				};
			}
			return ok(out.join('\n'));
		}
		case 'lists': {
			if (args.length === 0) return undefined;
			const terms = args.slice(1).map((t) => t.toLowerCase());
			const lists = await articleLists(http, first, wiki);
			if (lists === undefined) return noArticle(first, wiki);
			if (lists.length === 0) {
				return { out: null, error: `no lists in "${first}"` };
			}
			const holds = (item: string) =>
				terms.every((t) => item.toLowerCase().includes(t));
			const out: string[] = [];
			for (const [i, list] of lists.entries()) {
				if (terms.length > 0 && !list.items.some(holds)) continue;
				out.push(
					`list ${i + 1} of ${lists.length}${list.heading === '' ? '' : ` under "${list.heading}"`} (${list.items.length} items)`,
					...list.items
						.filter((item) => terms.length === 0 || holds(item))
						.map((item) => `  - ${item}`),
				);
			}
			if (out.length === 0) {
				return {
					out: null,
					error: `no item with ${args.slice(1).join(' ')} in the lists of "${first}"`,
				};
			}
			return ok(out.join('\n'));
		}
		case 'infobox': {
			if (args.length === 0) return undefined;
			const parts = await articleParts(http, named);
			if (parts === undefined) return noArticle(named, wiki);
			if (parts.infobox === null || parts.infobox.length === 0) {
				return { out: null, error: `no infobox in "${named}"` };
			}
			return ok(parts.infobox.join('\n'));
		}
		case 'category': {
			const found = await categoryMembers(http, named, wiki);
			if (found.pages.length + found.subcategories.length > 0) return ok(found);
			return {
				out: null,
				error: `no members: check that "Category:${named}" exists and is spelled as on the wiki`,
			};
		}
		case 'links':
			return ok(await pageLinks(http, named));
		default:
			return undefined;
	}
}
