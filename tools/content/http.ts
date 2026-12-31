import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { standard } from './tree.ts';

export const CLIENT = 'trivia-content-tools/0.1';

export interface Reply {
	status: number;
	header(name: string): string | null;
	text(): Promise<string>;
}

export interface HttpPorts {
	send(
		url: string,
		init: {
			method: 'GET' | 'POST';
			headers: Record<string, string>;
			body?: string;
		},
	): Promise<Reply>;
	sleep(ms: number): Promise<void>;
	now(): number;
	read(file: string): string | null;
	write(file: string, text: string): void;
}

export interface Http {
	get(url: string): Promise<string | null>;
	post(url: string, body: string, contentType: string): Promise<string | null>;
	sends(): number;
}

const PROXY_SENTENCE =
	'This shell sends its traffic through a proxy, and Node only uses one when asked: run this command as node --use-env-proxy <file>.';

export function proxyProblem(
	env: Record<string, string | undefined>,
	execArgv: string[],
): string | null {
	const proxied = ['HTTPS_PROXY', 'https_proxy', 'ALL_PROXY', 'all_proxy'].some(
		(name) => (env[name] ?? '') !== '',
	);
	if (!proxied) return null;
	if (execArgv.includes('--use-env-proxy') || env.NODE_USE_ENV_PROXY === '1')
		return null;
	return PROXY_SENTENCE;
}

class FatalStatus extends Error {}

const ATTEMPTS = 5;
const MAX_WAIT_MS = 120_000;
const RETRY_STATUSES = new Set([429, 500, 502, 503, 504]);

interface Request {
	method: 'GET' | 'POST';
	url: string;
	body?: string;
	contentType?: string;
}

function isObject(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isLagError(text: string): boolean {
	let parsed: unknown;
	try {
		parsed = JSON.parse(text);
	} catch {
		return false;
	}
	if (!isObject(parsed)) return false;
	const error = parsed.error;
	return isObject(error) && error.code === 'maxlag';
}

function waitFor(
	retryAfter: string | null,
	attempt: number,
	now: number,
): number {
	const doubling = 2000 * 2 ** (attempt - 1);
	let wait = doubling;
	if (retryAfter !== null) {
		const trimmed = retryAfter.trim();
		if (/^\d+$/.test(trimmed)) wait = Number(trimmed) * 1000;
		else {
			const date = Date.parse(trimmed);
			if (!Number.isNaN(date) && date > now) wait = date - now;
		}
	}
	return Math.min(wait, MAX_WAIT_MS);
}

export function createHttp(
	ports: HttpPorts,
	options: { cacheDir: string; gapMs: number },
): Http {
	const lastStart = new Map<string, number>();
	const inFlight = new Map<string, Promise<string | null>>();
	let sends = 0;

	function keyOf(request: Request): string {
		return createHash('sha256')
			.update(`${request.method} ${request.url}\n${request.body ?? ''}`)
			.digest('hex');
	}

	function cached(file: string, url: string): { body: string | null } | null {
		const text = ports.read(file);
		if (text === null) return null;
		let parsed: unknown;
		try {
			parsed = JSON.parse(text);
		} catch {
			return null;
		}
		if (!isObject(parsed) || parsed.url !== url) return null;
		if (parsed.status === 200 && typeof parsed.body === 'string')
			return { body: parsed.body };
		if (parsed.status === 404 && parsed.body === null) return { body: null };
		return null;
	}

	async function pace(host: string): Promise<void> {
		const now = ports.now();
		const earliest =
			options.gapMs > 0
				? (lastStart.get(host) ?? Number.NEGATIVE_INFINITY) + options.gapMs
				: now;
		const start = Math.max(now, earliest);
		lastStart.set(host, start);
		if (start > now) await ports.sleep(start - now);
	}

	type Attempt =
		| { body: string | null; status: 200 | 404 }
		| { failure: Error; retryAfter: string | null };

	async function attemptOnce(
		request: Request,
		headers: Record<string, string>,
		host: string,
	): Promise<Attempt> {
		try {
			const reply = await ports.send(
				request.url,
				request.body === undefined
					? { method: request.method, headers }
					: { method: request.method, headers, body: request.body },
			);
			if (reply.status === 200) {
				const text = await reply.text();
				if (!isLagError(text)) return { status: 200, body: text };
				return {
					failure: new Error(`maxlag from ${host}`),
					retryAfter: reply.header('retry-after'),
				};
			}
			if (reply.status === 404) return { status: 404, body: null };
			const failure = new Error(`${reply.status} from ${host}`);
			if (RETRY_STATUSES.has(reply.status))
				return { failure, retryAfter: reply.header('retry-after') };
			throw new FatalStatus(failure.message);
		} catch (error) {
			if (error instanceof FatalStatus) throw error;
			return {
				failure: error instanceof Error ? error : new Error(String(error)),
				retryAfter: null,
			};
		}
	}

	async function fetchFresh(
		request: Request,
		file: string,
	): Promise<string | null> {
		const host = new URL(request.url).host;
		const headers: Record<string, string> = {
			'User-Agent': CLIENT,
			'Api-User-Agent': CLIENT,
		};
		if (request.method === 'POST' && request.contentType !== undefined)
			headers['Content-Type'] = request.contentType;
		for (let attempt = 1; ; attempt++) {
			await pace(host);
			sends += 1;
			const result = await attemptOnce(request, headers, host);
			if ('failure' in result) {
				if (attempt >= ATTEMPTS) throw result.failure;
				await ports.sleep(waitFor(result.retryAfter, attempt, ports.now()));
				continue;
			}
			ports.write(
				file,
				standard({
					url: request.url,
					status: result.status,
					body: result.body,
				}),
			);
			return result.body;
		}
	}

	function run(request: Request): Promise<string | null> {
		const hash = keyOf(request);
		const file = `${options.cacheDir}/${hash.slice(0, 2)}/${hash}.json`;
		const stored = cached(file, request.url);
		if (stored !== null) return Promise.resolve(stored.body);
		const running = inFlight.get(hash);
		if (running !== undefined) return running;
		const promise = fetchFresh(request, file).finally(() =>
			inFlight.delete(hash),
		);
		inFlight.set(hash, promise);
		return promise;
	}

	return {
		sends: () => sends,
		get: (url) => run({ method: 'GET', url }),
		post: (url, body, contentType) =>
			run({ method: 'POST', url, body, contentType }),
	};
}

export type FetchLike = (
	url: string,
	init: {
		method: string;
		headers: Record<string, string>;
		body?: string;
		signal?: AbortSignal;
	},
) => Promise<{
	status: number;
	headers: { get(name: string): string | null };
	text(): Promise<string>;
	body?: { cancel(): Promise<void> } | null;
}>;

export function fetchSend(
	fetchLike: FetchLike,
	timeoutMs: number,
): HttpPorts['send'] {
	return async (url, init) => {
		const response = await fetchLike(url, {
			method: init.method,
			headers: init.headers,
			...(init.method === 'POST' && init.body !== undefined
				? { body: init.body }
				: {}),
			signal: AbortSignal.timeout(timeoutMs),
		});
		if (response.status !== 200) {
			try {
				await response.body?.cancel();
			} catch {}
		}
		return {
			status: response.status,
			header: (name) => response.headers.get(name),
			text: () => response.text(),
		};
	};
}

export function nodeHttp(cacheDir = 'content/cache'): Http {
	const problem = proxyProblem(process.env, process.execArgv);
	if (problem !== null) throw new Error(problem);
	const ports: HttpPorts = {
		send: fetchSend(fetch, 30_000),
		sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
		now: () => Date.now(),
		read(file) {
			try {
				return readFileSync(file, 'utf8');
			} catch {
				return null;
			}
		},
		write(file, text) {
			mkdirSync(dirname(file), { recursive: true });
			const temporary = `${file}.tmp`;
			writeFileSync(temporary, text);
			renameSync(temporary, file);
		},
	};
	return createHttp(ports, { cacheDir, gapMs: 1000 });
}
