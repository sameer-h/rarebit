export interface PageFlags {
	pictures: boolean;
	keyboard: number;
	script: string | null;
	state: string | null;
}

const NAME = /^[a-z0-9-]{1,40}$/;

function name(value: string | null): string | null {
	return value !== null && NAME.test(value) ? value : null;
}

function pixels(value: string | null): number {
	if (value === null || !/^\d{1,4}$/.test(value)) return 0;
	const n = Number(value);
	return n <= 1000 ? n : 0;
}

const HERE = new Set(['127.0.0.1', 'localhost', '[::1]']);

export function pageFlags(search: string, host = ''): PageFlags {
	const q = new URLSearchParams(search);
	const here = HERE.has(host);
	return {
		pictures: q.get('pictures') === '1',
		keyboard: here ? pixels(q.get('keyboard')) : 0,
		script: here ? name(q.get('script')) : null,
		state: name(q.get('state')),
	};
}
