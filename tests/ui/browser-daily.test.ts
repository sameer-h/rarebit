import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gzipSync } from 'node:zlib';
import { browserDaily } from '../../src/ui/game/browser.ts';

async function withFetch<T>(
	reply: Response,
	run: (asked: { url: string; init: RequestInit | undefined }[]) => Promise<T>,
): Promise<T> {
	const real = globalThis.fetch;
	const asked: { url: string; init: RequestInit | undefined }[] = [];
	globalThis.fetch = (async (url: unknown, init?: RequestInit) => {
		asked.push({ url: String(url), init });
		return reply;
	}) as typeof fetch;
	try {
		return await run(asked);
	} finally {
		globalThis.fetch = real;
	}
}

test('a daily file is fetched from /d/ without the cache', async () => {
	await withFetch(new Response(new Uint8Array([1, 2, 3])), async (asked) => {
		const bytes = await browserDaily().bytes('d/2026-12-18/hard.play.bin');
		assert.deepEqual(bytes, new Uint8Array([1, 2, 3]));
		assert.equal(asked[0]?.url, '/d/2026-12-18/hard.play.bin');
		assert.equal(asked[0]?.init?.cache, 'no-cache');
	});
});

test('a 404, a 500, a 503 and any other status but 200 are no file, never an error', async () => {
	for (const status of [404, 500, 503, 204, 301]) {
		await withFetch(new Response(null, { status }), async () => {
			assert.equal(await browserDaily().bytes('d/x'), null, String(status));
		});
	}
});

test('a fetch that fails outright is no file, never an error', async () => {
	const real = globalThis.fetch;
	globalThis.fetch = (async () => {
		throw new TypeError('Failed to fetch');
	}) as typeof fetch;
	try {
		assert.equal(await browserDaily().bytes('d/x'), null);
	} finally {
		globalThis.fetch = real;
	}
});

test('gunzip gives the original bytes, and a cut file rejects instead of hanging', async () => {
	const original = new TextEncoder().encode('a daily file '.repeat(200));
	const zipped = new Uint8Array(gzipSync(original));
	assert.deepEqual(await browserDaily().gunzip(zipped), original);
	const cut = zipped.slice(0, Math.floor(zipped.length / 2));
	let timer: ReturnType<typeof setTimeout> | undefined;
	const slow = new Promise<string>((resolve) => {
		timer = setTimeout(() => resolve('hung'), 1000);
	});
	const outcome = await Promise.race([
		browserDaily()
			.gunzip(cut)
			.then(
				() => 'resolved',
				() => 'rejected',
			),
		slow,
	]);
	clearTimeout(timer);
	assert.equal(outcome, 'rejected');
});
