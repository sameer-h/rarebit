import type { Http } from './http.ts';
import { field, isObject, parse } from './json.ts';

export interface Window {
	from: string;
	to: string;
}

function pad(n: number): string {
	return String(n).padStart(2, '0');
}

export function window12(today: string): Window {
	const year = Number(today.slice(0, 4));
	const month = Number(today.slice(5, 7));
	const to = new Date(Date.UTC(year, month - 2, 1));
	const from = new Date(Date.UTC(year, month - 13, 1));
	const name = (date: Date): string =>
		`${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}`;
	return { from: name(from), to: name(to) };
}

function monthsOf(window: Window): string[] {
	const months: string[] = [];
	let year = Number(window.from.slice(0, 4));
	let month = Number(window.from.slice(5, 7));
	const endYear = Number(window.to.slice(0, 4));
	const endMonth = Number(window.to.slice(5, 7));
	while (year < endYear || (year === endYear && month <= endMonth)) {
		months.push(`${year}${pad(month)}`);
		month += 1;
		if (month > 12) {
			month = 1;
			year += 1;
		}
	}
	return months;
}

export function viewsUrl(title: string, window: Window): string {
	const last = new Date(
		Date.UTC(Number(window.to.slice(0, 4)), Number(window.to.slice(5, 7)), 0),
	).getUTCDate();
	const from = `${window.from.replace('-', '')}0100`;
	const to = `${window.to.replace('-', '')}${pad(last)}00`;
	return `https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/en.wikipedia/all-access/user/${encodeURIComponent(title.replaceAll(' ', '_'))}/monthly/${from}/${to}`;
}

export function yearly(text: string, window: Window): number {
	const list = field(parse(text), 'items');
	const byMonth = new Map<string, number>();
	if (Array.isArray(list))
		for (const entry of list) {
			if (!isObject(entry)) continue;
			const stamp = field(entry, 'timestamp');
			const count = field(entry, 'views');
			if (typeof stamp === 'string' && typeof count === 'number')
				byMonth.set(stamp.slice(0, 6), count);
		}
	const counts = monthsOf(window)
		.map((month) => byMonth.get(month) ?? 0)
		.sort((a, b) => a - b);
	if (counts.length === 0) return 0;
	const middle = counts.length >> 1;
	const median =
		counts.length % 2 === 1
			? (counts[middle] ?? 0)
			: ((counts[middle - 1] ?? 0) + (counts[middle] ?? 0)) / 2;
	return Math.round(12 * median);
}

export async function views(
	http: Http,
	title: string,
	window: Window,
): Promise<number | null> {
	const text = await http.get(viewsUrl(title, window));
	return text === null ? null : yearly(text, window);
}
