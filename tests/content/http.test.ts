import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
	CLIENT,
	createHttp,
	type FetchLike,
	fetchSend,
	type HttpPorts,
	proxyProblem,
	type Reply,
} from '../../tools/content/http.ts';
import { sourceFiles } from '../tools/files.ts';

const ok = (text: string): Reply => ({
	status: 200,
	header: () => null,
	text: async () => text,
});
const status = (code: number, headers: Record<string, string> = {}): Reply => ({
	status: code,
	header: (n) => headers[n.toLowerCase()] ?? null,
	text: async () => '',
});

const START = 1_000_000;

function fake(replies: (Reply | Error)[], options: { failWrite?: Error } = {}) {
	const queue = [...replies];
	const sent: {
		url: string;
		method: string;
		headers: Record<string, string>;
		body?: string | undefined;
		at: number;
	}[] = [];
	const slept: number[] = [];
	const files = new Map<string, string>();
	const pending: { wake: number; order: number; resolve: () => void }[] = [];
	let clock = START;
	let order = 0;
	let scheduled = false;

	function advance() {
		scheduled = false;
		pending.sort((x, y) => x.wake - y.wake || x.order - y.order);
		const next = pending.shift();
		if (next === undefined) return;
		clock = Math.max(clock, next.wake);
		next.resolve();
		if (pending.length > 0) schedule();
	}
	function schedule() {
		if (scheduled) return;
		scheduled = true;
		setImmediate(advance);
	}

	const ports: HttpPorts = {
		async send(url, init) {
			sent.push({
				url,
				method: init.method,
				headers: init.headers,
				body: init.body,
				at: clock - START,
			});
			const next = queue.shift();
			if (next === undefined) throw new Error('no reply left');
			if (next instanceof Error) throw next;
			return next;
		},
		sleep(ms) {
			slept.push(ms);
			return new Promise<void>((resolve) => {
				pending.push({ wake: clock + ms, order: order++, resolve });
				schedule();
			});
		},
		now: () => clock,
		read: (file) => files.get(file) ?? null,
		write: (file, text) => {
			if (options.failWrite) throw options.failWrite;
			files.set(file, text);
		},
	};
	return { ports, sent, slept, files };
}

test('a reply is stored and the second ask sends nothing', async () => {
	const f = fake([ok('one')]);
	const http = createHttp(f.ports, { cacheDir: 'c', gapMs: 1000 });
	assert.equal(await http.get('https://a.example/x'), 'one');
	assert.equal(await http.get('https://a.example/x'), 'one');
	assert.equal(f.sent.length, 1);
	assert.deepEqual(f.slept, []);
	const [file] = [...f.files.keys()];
	assert.match(file ?? '', /^c\/[0-9a-f]{2}\/[0-9a-f]{64}\.json$/);
});

test('the client says who it is and nothing more', async () => {
	const f = fake([ok('x'), ok('y')]);
	const http = createHttp(f.ports, { cacheDir: 'c', gapMs: 0 });
	await http.get('https://a.example/x');
	await http.post(
		'https://a.example/q',
		'query=1',
		'application/x-www-form-urlencoded',
	);
	assert.deepEqual(f.sent[0]?.headers, {
		'User-Agent': CLIENT,
		'Api-User-Agent': CLIENT,
	});
	assert.deepEqual(f.sent[1]?.headers, {
		'User-Agent': CLIENT,
		'Api-User-Agent': CLIENT,
		'Content-Type': 'application/x-www-form-urlencoded',
	});
	assert.equal(CLIENT, 'trivia-content-tools/0.1');
	assert.doesNotMatch(CLIENT, /@|rarebit/i);
});

test('a page that is not there is remembered as nothing', async () => {
	const f = fake([status(404)]);
	const http = createHttp(f.ports, { cacheDir: 'c', gapMs: 0 });
	assert.equal(await http.get('https://a.example/none'), null);
	assert.equal(await http.get('https://a.example/none'), null);
	assert.equal(f.sent.length, 1);
});

test('two sends to one host are a gap apart, and another host does not wait', async () => {
	const f = fake([ok('1'), ok('2'), ok('3')]);
	const http = createHttp(f.ports, { cacheDir: 'c', gapMs: 1000 });
	await http.get('https://a.example/1');
	await http.get('https://b.example/1');
	await http.get('https://a.example/2');
	assert.deepEqual(f.slept, [1000]);
});

test('a throttled request waits as long as it is told, then goes through', async () => {
	const f = fake([status(429, { 'retry-after': '3' }), ok('fine')]);
	const http = createHttp(f.ports, { cacheDir: 'c', gapMs: 0 });
	assert.equal(await http.get('https://a.example/x'), 'fine');
	assert.deepEqual(f.slept, [3000]);
});

test('five failures in a row are an error, with doubling waits between', async () => {
	const f = fake([
		status(503),
		status(503),
		status(503),
		status(503),
		status(503),
	]);
	const http = createHttp(f.ports, { cacheDir: 'c', gapMs: 0 });
	await assert.rejects(http.get('https://a.example/x'), /503 from a\.example/);
	assert.deepEqual(f.slept, [2000, 4000, 8000, 16000]);
	assert.equal(f.files.size, 0);
});

test('a lag error inside a 200 is a failure to try again, not an answer', async () => {
	const f = fake([
		ok('{"error":{"code":"maxlag","info":"5 seconds lagged"}}'),
		ok('{"entities":{}}'),
	]);
	const http = createHttp(f.ports, { cacheDir: 'c', gapMs: 0 });
	assert.equal(await http.get('https://a.example/x'), '{"entities":{}}');
	assert.equal(f.sent.length, 2);
});

test('a dropped connection is tried again, a refusal is not, and a wait is never over two minutes', async () => {
	const dropped = fake([new Error('socket hang up'), ok('back')]);
	assert.equal(
		await createHttp(dropped.ports, { cacheDir: 'c', gapMs: 0 }).get(
			'https://a.example/x',
		),
		'back',
	);
	const refused = fake([status(403)]);
	await assert.rejects(
		createHttp(refused.ports, { cacheDir: 'c', gapMs: 0 }).get(
			'https://a.example/x',
		),
		/403 from a\.example/,
	);
	assert.equal(refused.sent.length, 1);
	const slow = fake([status(503, { 'retry-after': '9999' }), ok('x')]);
	await createHttp(slow.ports, { cacheDir: 'c', gapMs: 0 }).get(
		'https://a.example/x',
	);
	assert.deepEqual(slow.slept, [120000]);
});

test('two asks for one thing at once share a send, and a post is stored by its body', async () => {
	const f = fake([ok('one'), ok('two')]);
	const http = createHttp(f.ports, { cacheDir: 'c', gapMs: 0 });
	const [a, b] = await Promise.all([
		http.get('https://a.example/x'),
		http.get('https://a.example/x'),
	]);
	assert.deepEqual([a, b, f.sent.length], ['one', 'one', 1]);
	assert.equal(
		await http.post('https://a.example/q', 'q=1', 'text/plain'),
		'two',
	);
	assert.equal(f.files.size, 2);
});

test('a retry-after date, a past date and nonsense all behave', async () => {
	const future = new Date(1_000_000 + 7000).toUTCString();
	const a = fake([status(503, { 'retry-after': future }), ok('x')]);
	await createHttp(a.ports, { cacheDir: 'c', gapMs: 0 }).get(
		'https://a.example/x',
	);
	assert.ok((a.slept[0] ?? 0) >= 6000 && (a.slept[0] ?? 0) <= 7000);
	const past = fake([
		status(503, { 'retry-after': new Date(0).toUTCString() }),
		ok('x'),
	]);
	await createHttp(past.ports, { cacheDir: 'c', gapMs: 0 }).get(
		'https://a.example/x',
	);
	assert.deepEqual(past.slept, [2000]);
	const junk = fake([status(503, { 'retry-after': 'soon' }), ok('x')]);
	await createHttp(junk.ports, { cacheDir: 'c', gapMs: 0 }).get(
		'https://a.example/x',
	);
	assert.deepEqual(junk.slept, [2000]);
});

test('other bodies are answers, and a bad cache file is ignored', async () => {
	const f = fake([
		ok('not json'),
		ok('{"error":{"code":"other"}}'),
		ok('fresh'),
	]);
	const http = createHttp(f.ports, { cacheDir: 'c', gapMs: 0 });
	assert.equal(await http.get('https://a.example/1'), 'not json');
	assert.equal(
		await http.get('https://a.example/2'),
		'{"error":{"code":"other"}}',
	);
	for (const key of f.files.keys()) f.files.set(key, '{broken');
	assert.equal(await http.get('https://a.example/1'), 'fresh');
	assert.equal(f.sent.length, 3);
});

test('ten calls at once to one host start one gap apart', async () => {
	const f = fake(Array.from({ length: 10 }, (_, i) => ok(String(i))));
	const http = createHttp(f.ports, { cacheDir: 'c', gapMs: 1000 });
	await Promise.all(
		Array.from({ length: 10 }, (_, i) => http.get(`https://a.example/${i}`)),
	);
	assert.deepEqual(
		f.sent.map((s) => s.at),
		[0, 1000, 2000, 3000, 4000, 5000, 6000, 7000, 8000, 9000],
	);
});

test('two hosts at once are paced separately', async () => {
	const f = fake(Array.from({ length: 10 }, () => ok('x')));
	const http = createHttp(f.ports, { cacheDir: 'c', gapMs: 1000 });
	await Promise.all(
		Array.from({ length: 10 }, (_, i) =>
			http.get(`https://${i % 2 === 0 ? 'a' : 'b'}.example/${i}`),
		),
	);
	for (const host of ['a.example', 'b.example'])
		assert.deepEqual(
			f.sent.filter((s) => new URL(s.url).host === host).map((s) => s.at),
			[0, 1000, 2000, 3000, 4000],
			host,
		);
});

test('a throttle in the middle of overlapping calls never breaks the gap', async () => {
	const f = fake([
		ok('1'),
		status(429, { 'retry-after': '3' }),
		ok('3'),
		ok('2'),
	]);
	const http = createHttp(f.ports, { cacheDir: 'c', gapMs: 1000 });
	await Promise.all([1, 2, 3].map((i) => http.get(`https://a.example/${i}`)));
	const starts = f.sent.map((s) => s.at).sort((x, y) => x - y);
	assert.equal(starts.length, 4);
	for (let i = 1; i < starts.length; i++)
		assert.ok((starts[i] ?? 0) - (starts[i - 1] ?? 0) >= 1000, starts.join());
});

test('a reply that cannot be stored is an error, not a reason to send again', async () => {
	for (const reply of [ok('x'), status(404)]) {
		const f = fake([reply, ok('again')], { failWrite: new Error('disk full') });
		const http = createHttp(f.ports, { cacheDir: 'c', gapMs: 0 });
		await assert.rejects(http.get('https://a.example/x'), /disk full/);
		assert.equal(f.sent.length, 1);
	}
});

test('a lag error waits for its Retry-After', async () => {
	const lag: Reply = {
		status: 200,
		header: (n) => (n.toLowerCase() === 'retry-after' ? '7' : null),
		text: async () => '{"error":{"code":"maxlag"}}',
	};
	const f = fake([lag, ok('fine')]);
	const http = createHttp(f.ports, { cacheDir: 'c', gapMs: 0 });
	assert.equal(await http.get('https://a.example/x'), 'fine');
	assert.deepEqual(f.slept, [7000]);
});

type Init = Parameters<FetchLike>[1];

function standIn(
	status: number,
	body = 'text',
	headers: Record<string, string> = {},
) {
	const calls: { url: string; init: Init }[] = [];
	const cancelled: boolean[] = [];
	const fetchLike: FetchLike = async (url, init) => {
		calls.push({ url, init });
		return {
			status,
			headers: { get: (n) => headers[n.toLowerCase()] ?? null },
			text: async () => body,
			body: { cancel: async () => void cancelled.push(true) },
		};
	};
	return { fetchLike, calls, cancelled };
}

const CLIENT_HEADERS = { 'User-Agent': CLIENT, 'Api-User-Agent': CLIENT };

test('the adapter passes a get with the client headers and no body at all', async () => {
	const s = standIn(200);
	await fetchSend(s.fetchLike, 1000)('https://a.example/x', {
		method: 'GET',
		headers: CLIENT_HEADERS,
	});
	const init = s.calls[0]?.init;
	assert.equal(s.calls[0]?.url, 'https://a.example/x');
	assert.equal(init?.method, 'GET');
	assert.deepEqual(init?.headers, CLIENT_HEADERS);
	assert.equal(init !== undefined && 'body' in init, false);
	assert.ok(init?.signal instanceof AbortSignal);
});

test('the adapter passes a post with its body and three headers', async () => {
	const s = standIn(200);
	const headers = { ...CLIENT_HEADERS, 'Content-Type': 'text/plain' };
	await fetchSend(s.fetchLike, 1000)('https://a.example/q', {
		method: 'POST',
		headers,
		body: 'q=1',
	});
	assert.equal(s.calls[0]?.init.method, 'POST');
	assert.equal(s.calls[0]?.init.body, 'q=1');
	assert.deepEqual(s.calls[0]?.init.headers, headers);
	assert.ok(s.calls[0]?.init.signal instanceof AbortSignal);
});

test('the adapter reads a header, or null, and the text later', async () => {
	const s = standIn(503, 'later', { 'retry-after': '4' });
	const reply = await fetchSend(s.fetchLike, 1000)('https://a.example/x', {
		method: 'GET',
		headers: CLIENT_HEADERS,
	});
	assert.equal(reply.status, 503);
	assert.equal(reply.header('retry-after'), '4');
	assert.equal(reply.header('x-missing'), null);
	assert.equal(await reply.text(), 'later');
});

test('the adapter cancels the body of every reply but a 200', async () => {
	for (const [code, expected] of [
		[404, 1],
		[503, 1],
		[200, 0],
	] as const) {
		const s = standIn(code);
		await fetchSend(s.fetchLike, 1000)('https://a.example/x', {
			method: 'GET',
			headers: CLIENT_HEADERS,
		});
		assert.equal(s.cancelled.length, expected, String(code));
	}
});

test('the adapter ignores a failing cancel and passes a throw on', async () => {
	const failing: FetchLike = async () => ({
		status: 500,
		headers: { get: () => null },
		text: async () => '',
		body: {
			cancel: async () => {
				throw new Error('cancel failed');
			},
		},
	});
	const reply = await fetchSend(failing, 1000)('https://a.example/x', {
		method: 'GET',
		headers: CLIENT_HEADERS,
	});
	assert.equal(reply.status, 500);
	const boom = new Error('boom');
	const throwing: FetchLike = async () => {
		throw boom;
	};
	await assert.rejects(
		fetchSend(throwing, 1000)('https://a.example/x', {
			method: 'GET',
			headers: CLIENT_HEADERS,
		}),
		(error) => error === boom,
	);
});

test('the client over the adapter retries a 503 and stores the 200', async () => {
	const f = fake([]);
	let n = 0;
	const fetchLike: FetchLike = async () => {
		n++;
		return {
			status: n === 1 ? 503 : 200,
			headers: { get: () => null },
			text: async () => 'done',
			body: null,
		};
	};
	const http = createHttp(
		{ ...f.ports, send: fetchSend(fetchLike, 1000) },
		{ cacheDir: 'c', gapMs: 0 },
	);
	assert.equal(await http.get('https://a.example/x'), 'done');
	assert.equal(n, 2);
	assert.deepEqual(f.slept, [2000]);
	assert.equal(f.files.size, 1);
});

test('only the client calls fetch, and no test goes near the real one', () => {
	for (const file of sourceFiles('tools/content'))
		if (!file.endsWith('/http.ts'))
			assert.doesNotMatch(readFileSync(file, 'utf8'), /\bfetch\(/, file);
	for (const file of sourceFiles('tests'))
		assert.doesNotMatch(readFileSync(file, 'utf8'), /nodeHttp\(/, file);
});

test('the client counts what it sends, each retry too, and not what the cache answers', async () => {
	const f = fake([status(503), ok('one'), ok('two')]);
	const http = createHttp(f.ports, { cacheDir: 'c', gapMs: 0 });
	assert.equal(http.sends(), 0);
	assert.equal(await http.get('https://a.example/x'), 'one');
	assert.equal(http.sends(), 2);
	assert.equal(await http.get('https://a.example/x'), 'one');
	assert.equal(http.sends(), 2);
	assert.equal(await http.get('https://a.example/y'), 'two');
	assert.equal(http.sends(), 3);
});

const SENTENCE =
	'This shell sends its traffic through a proxy, and Node only uses one when asked: run this command as node --use-env-proxy <file>.';

test('a proxy in the shell that Node was not asked to use is a problem', () => {
	for (const name of ['HTTPS_PROXY', 'https_proxy', 'ALL_PROXY', 'all_proxy'])
		assert.equal(proxyProblem({ [name]: 'http://p:1' }, []), SENTENCE, name);
});

test('no proxy, an empty one, or Node asked to use it is no problem', () => {
	assert.equal(proxyProblem({}, []), null);
	assert.equal(proxyProblem({ HTTPS_PROXY: '' }, []), null);
	assert.equal(proxyProblem({ HTTPS_PROXY: undefined }, []), null);
	assert.equal(
		proxyProblem({ HTTPS_PROXY: 'http://p:1' }, ['--use-env-proxy']),
		null,
	);
	assert.equal(
		proxyProblem({ HTTPS_PROXY: 'http://p:1', NODE_USE_ENV_PROXY: '1' }, []),
		null,
	);
	assert.equal(
		proxyProblem({ HTTPS_PROXY: 'http://p:1', NODE_USE_ENV_PROXY: '0' }, []),
		SENTENCE,
	);
});
