import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import {
	type DailyPorts,
	dailyContent,
	dailyPath,
} from '../src/content/daily.ts';
import { isPlayFile, isRevealFile } from '../src/content/file.ts';
import type { TestPrompt } from '../src/content/fixture.ts';
import { dayIndex, dayKey } from '../src/core/day.ts';
import { ROUNDS } from '../src/core/types.ts';
import { bundleLeaks, eggsToGuard, testLabels } from './bundle.ts';
import { decode } from './content/daily.ts';
import { loadTree } from './content/shape.ts';
import { contentMode } from './content/vite.ts';
import { ROUTES, routesFor } from './routes.ts';
import { servePreview } from './serve.ts';

let failed = false;
let stop = () => {};

function fail(line: string): void {
	console.error(`smoke fail: ${line}`);
	failed = true;
}

async function testRounds(base: string): Promise<void> {
	const day = dayIndex(new Date());
	const key = dayKey(day);
	const real =
		contentMode(process.env, existsSync('content/days.json')) === 'real';
	for (const round of ROUNDS) {
		for (const kind of ['play', 'reveal'] as const) {
			const path = dailyPath(day, round, kind, 't');
			const res = await fetch(`${base}/${path}`);
			let valid = false;
			if (res.status === 200) {
				try {
					const file = decode(
						new Uint8Array(await res.arrayBuffer()),
						key,
						round,
						kind,
					);
					valid =
						kind === 'play'
							? isPlayFile(file, key, round)
							: isRevealFile(file, key, round);
				} catch {
					valid = false;
				}
			}
			if (real && valid) fail(`${path} is served by a build of real days`);
			if (!real && !valid) fail(`${path} is not a daily file`);
		}
	}
}

async function dailyFiles(base: string): Promise<void> {
	const day = dayIndex(new Date());
	const key = dayKey(day);
	const fetched = new Map<string, Uint8Array>();
	for (const round of ROUNDS) {
		for (const kind of ['play', 'reveal'] as const) {
			const path = dailyPath(day, round, kind);
			const res = await fetch(`${base}/${path}`);
			if (res.status !== 200) {
				fail(`${path} returned ${res.status}`);
				continue;
			}
			const bytes = new Uint8Array(await res.arrayBuffer());
			try {
				const file = decode(bytes, key, round, kind);
				const ok =
					kind === 'play'
						? isPlayFile(file, key, round)
						: isRevealFile(file, key, round);
				if (ok) fetched.set(path, bytes);
				else fail(`${path} does not pass its check`);
			} catch (e) {
				fail(`${path} does not decode: ${e instanceof Error ? e.message : e}`);
			}
		}
	}
	const ports: DailyPorts = {
		bytes: async (path) => fetched.get(path) ?? null,
		gunzip: async (bytes) => new Uint8Array(gunzipSync(bytes)),
	};
	const source = dailyContent(ports);
	for (const round of ROUNDS) {
		const play = await source.play(round, day);
		const reveal = await source.reveal(round, day);
		if (play === null || reveal === null) {
			if (fetched.has(dailyPath(day, round, 'play')))
				fail(`${round} files for ${key} could not be read together`);
			continue;
		}
		const hint = reveal.answers[0]?.find((a) => a.bits === 1);
		if (hint === undefined) {
			fail(`${round} has no answer worth 1 bit in its first prompt`);
			continue;
		}
		const verdict = await play.judge.judge(0, hint.label);
		const accepted =
			(verdict.kind === 'accept' || verdict.kind === 'confirm') &&
			verdict.answer.id === hint.id;
		if (!accepted)
			fail(`${round} does not accept its own hint answer "${hint.label}"`);
	}
}

function noAnswersInBundle(): void {
	const prompts = JSON.parse(
		readFileSync('tests/fixtures/match/prompts.json', 'utf8'),
	) as Record<string, TestPrompt>;
	const bundles: Record<string, string> = {};
	for (const name of readdirSync('dist/assets'))
		if (name.endsWith('.js'))
			bundles[`dist/assets/${name}`] = readFileSync(
				`dist/assets/${name}`,
				'utf8',
			);
	const real =
		contentMode(process.env, existsSync('content/days.json')) === 'real';
	const guard = real
		? eggsToGuard(loadTree('content').tree)
		: { eggs: [], problems: [] };
	for (const problem of guard.problems) fail(problem);
	for (const line of bundleLeaks(
		bundles,
		testLabels(prompts),
		readFileSync('src/game/script.ts', 'utf8'),
		guard.eggs,
	))
		fail(line);
}

try {
	const server = await servePreview();
	stop = server.stop;
	for (const r of routesFor(process.env)) {
		const res = await fetch(server.base + r.path);
		const body = await res.text();
		if (res.status !== 200) {
			fail(`${r.path} returned ${res.status}`);
		} else if (!body.includes(r.marker)) {
			fail(`${r.path} lacks marker ${r.marker}`);
		}
	}
	await dailyFiles(server.base);
	await testRounds(server.base);
	if (!failed) console.log('smoke ok: 4 daily files');
	noAnswersInBundle();
	const home = await (await fetch(`${server.base}/`)).text();
	for (const path of ['/cards.html', '/_cards.json']) {
		const res = await fetch(server.base + path);
		const body = await res.text();
		if (res.status === 200 && body !== home)
			fail(`${path} is served by a build`);
	}
	const served = routesFor(process.env);
	for (const r of ROUTES.filter((route) => !served.includes(route))) {
		const res = await fetch(server.base + r.path);
		const body = await res.text();
		if (res.status === 200 && body.includes(r.marker))
			fail(`${r.path} is served by a public build`);
	}
} catch (e) {
	fail(e instanceof Error ? e.message : String(e));
} finally {
	stop();
}

if (failed) process.exit(1);
console.log(`smoke ok: ${routesFor(process.env).length} routes`);
