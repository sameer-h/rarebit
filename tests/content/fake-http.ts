import type { Http } from '../../tools/content/http.ts';

export type Scripted = string | null | { text: string | null; sent: true };

export const sent = (text: string | null): Scripted => ({ text, sent: true });

export function scripted(replies: Scripted[]): {
	http: Http;
	asked: string[];
	posted: { url: string; body: string; contentType: string }[];
} {
	const asked: string[] = [];
	const posted: { url: string; body: string; contentType: string }[] = [];
	let sends = 0;
	function next(): string | null {
		const reply = replies.shift() ?? null;
		if (reply === null || typeof reply === 'string') return reply;
		sends += 1;
		return reply.text;
	}
	const http: Http = {
		get: async (url) => {
			asked.push(url);
			return next();
		},
		post: async (url, body, contentType) => {
			posted.push({ url, body, contentType });
			return next();
		},
		sends: () => sends,
	};
	return { http, asked, posted };
}

export function answering(table: (url: string) => string | null | Error): {
	http: Http;
	asked: string[];
} {
	const asked: string[] = [];
	let sends = 0;
	const http: Http = {
		get: async (url) => {
			asked.push(url);
			const reply = table(url);
			if (reply instanceof Error) throw reply;
			sends += 1;
			return reply;
		},
		post: async () => {
			throw new Error('no post expected');
		},
		sends: () => sends,
	};
	return { http, asked };
}
