import type { Http } from './http.ts';
import { field, parse } from './json.ts';

const BATCH = 50;
const QUOTA_FLOOR = 5;

export function tagsUrl(tags: string[]): string {
	return `https://api.stackexchange.com/2.3/tags/${tags.map(encodeURIComponent).join(';')}/info?site=stackoverflow&pagesize=100`;
}

export function parseTags(text: string): {
	counts: Map<string, number>;
	quota: number | null;
	backoff: number;
} {
	const counts = new Map<string, number>();
	const parsed = parse(text);
	const list = field(parsed, 'items');
	if (Array.isArray(list))
		for (const entry of list) {
			const name = field(entry, 'name');
			const count = field(entry, 'count');
			if (typeof name === 'string' && typeof count === 'number')
				counts.set(name, count);
		}
	const quota = field(parsed, 'quota_remaining');
	const backoff = field(parsed, 'backoff');
	return {
		counts,
		quota: typeof quota === 'number' ? quota : null,
		backoff: typeof backoff === 'number' ? backoff : 0,
	};
}

export async function tagCounts(
	http: Http,
	tags: string[],
	sleep: (ms: number) => Promise<void>,
): Promise<Map<string, number>> {
	const names = [...new Set(tags.map((tag) => tag.toLowerCase()))].sort();
	const counts = new Map<string, number>();
	for (let start = 0; start < names.length; start += BATCH) {
		const before = http.sends();
		const text = await http.get(tagsUrl(names.slice(start, start + BATCH)));
		const more = start + BATCH < names.length;
		if (text === null) continue;
		const parsed = parseTags(text);
		for (const [name, count] of parsed.counts) counts.set(name, count);
		if (http.sends() === before) continue;
		if (more && parsed.quota !== null && parsed.quota <= QUOTA_FLOOR)
			throw new Error('Stack Exchange quota is nearly used up');
		if (more && parsed.backoff > 0) await sleep(parsed.backoff * 1000);
	}
	return counts;
}
