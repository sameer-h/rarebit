import { existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { Plugin } from 'vite';
import { dayKey, parseDayKey } from '../../src/core/day.ts';
import { ROUNDS, type Round } from '../../src/core/types.ts';
import { type CardsReply, cardsReply } from './cards.ts';
import { buildDay } from './daily.ts';
import { checkLoaded } from './rules.ts';
import { testDay } from './testday.ts';
import { type Problem, showProblem } from './tree.ts';
import type { Tree } from './types.ts';

const DIR = 'content';
const FILE = /^\/([dt])\/([^/]+)\/(standard|hard)\.(play|reveal)\.bin$/;

export type Mode = 'test' | 'real';

export function contentMode(
	env: Record<string, string | undefined>,
	hasDays: boolean,
): Mode {
	const asked = env.RAREBIT_CONTENT;
	if (asked === undefined || asked === '') return hasDays ? 'real' : 'test';
	if (asked === 'test') return 'test';
	if (asked === 'real') {
		if (!hasDays)
			throw new Error('RAREBIT_CONTENT=real needs content/days.json');
		return 'real';
	}
	throw new Error(`RAREBIT_CONTENT must be test or real, not ${asked}`);
}

export function windowOf(today: string, ahead: number): string[] {
	const at = parseDayKey(today);
	if (at === null) throw new Error(`${today} is not a day`);
	const out: string[] = [];
	for (let day = at - 1; day <= at + ahead; day++) out.push(dayKey(day));
	return out;
}

export function daysFiles(
	mode: Mode,
	dir: string,
	days: string[],
	deps: Pick<Deps, 'load' | 'build'> = { load: checkLoaded, build: buildDay },
): Record<string, Uint8Array> {
	const files: Record<string, Uint8Array> = {};
	if (mode === 'test') {
		for (const day of days) {
			for (const round of ROUNDS) {
				const built = testDay(day, round);
				for (const root of ['d', 't']) {
					files[`${root}/${day}/${round}.play.bin`] = built.play;
					files[`${root}/${day}/${round}.reveal.bin`] = built.reveal;
				}
			}
		}
		return files;
	}
	const { tree, problems } = deps.load(dir);
	if (problems.length > 0)
		throw new Error(problems.map(showProblem).join('\n'));
	for (const day of days) {
		for (const round of ROUNDS) {
			const built = deps.build(tree, day, round);
			files[`d/${day}/${round}.play.bin`] = built.play;
			files[`d/${day}/${round}.reveal.bin`] = built.reveal;
		}
	}
	return files;
}

export function dayFiles(
	mode: Mode,
	dir: string,
	day: string,
	deps?: Pick<Deps, 'load' | 'build'>,
): Record<string, Uint8Array> {
	return daysFiles(mode, dir, [day], deps);
}

export interface Deps {
	load(dir: string): { tree: Tree; problems: Problem[] };
	stamp(dir: string): string;
	build(
		tree: Tree,
		day: string,
		round: Round,
	): { play: Uint8Array; reveal: Uint8Array };
}

export function stampOf(dir: string): string {
	if (!existsSync(dir)) return '';
	const parts: string[] = [];
	for (const name of readdirSync(dir, { recursive: true }).sort()) {
		const path = String(name);
		if (/^(cache|work)(\/|$)/.test(path)) continue;
		const info = statSync(join(dir, path));
		if (info.isFile()) parts.push(`${path}:${info.mtimeMs}:${info.size}`);
	}
	return parts.join('\n');
}

export type Answer = { status: 200; body: Uint8Array } | { status: 404 } | null;

export function createAnswerer(
	deps: Deps,
): (url: string, mode: Mode, dir: string, method?: string) => Answer {
	let kept: { dir: string; stamp: string; tree: Tree } | null = null;
	const treeOf = (dir: string): Tree => {
		const stamp = deps.stamp(dir);
		if (kept?.dir === dir && kept.stamp === stamp) return kept.tree;
		const { tree, problems } = deps.load(dir);
		if (problems.length > 0) {
			kept = null;
			throw new Error(problems.map(showProblem).join('\n'));
		}
		kept = { dir, stamp, tree };
		return tree;
	};
	return (url, mode, dir, method = 'GET') => {
		const path = url.split(/[?#]/, 1)[0] ?? '';
		if (!path.startsWith('/d/') && !path.startsWith('/t/')) return null;
		if (method !== 'GET' && method !== 'HEAD') return null;
		const found = FILE.exec(path);
		const root = found?.[1];
		const day = found?.[2];
		const round = found?.[3];
		const kind = found?.[4];
		if (
			day === undefined ||
			parseDayKey(day) === null ||
			(round !== 'standard' && round !== 'hard') ||
			(kind !== 'play' && kind !== 'reveal')
		)
			return { status: 404 };
		const built =
			mode === 'test' || root === 't'
				? testDay(day, round)
				: deps.build(treeOf(dir), day, round);
		return { status: 200, body: built[kind] };
	};
}

export const answerFor = createAnswerer({
	load: checkLoaded,
	stamp: stampOf,
	build: buildDay,
});

const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

export type CardsAnswer =
	{ status: 200; body: CardsReply } | { status: 403; body: string } | null;

export function createCardsAnswerer(deps: {
	load(dir: string): { tree: Tree; problems: Problem[] };
	stamp(dir: string): string;
}): (
	url: string,
	dir: string,
	method?: string,
	address?: string,
) => CardsAnswer {
	let kept: { dir: string; stamp: string; reply: CardsReply } | null = null;
	return (url, dir, method = 'GET', address) => {
		const path = url.split(/[?#]/, 1)[0] ?? '';
		if (path !== '/_cards.json') return null;
		if (method !== 'GET' && method !== 'HEAD') return null;
		if (address === undefined || !LOOPBACK.has(address))
			return {
				status: 403,
				body: 'The prompt cards are served to this machine only.',
			};
		const stamp = deps.stamp(dir);
		if (kept?.dir === dir && kept.stamp === stamp)
			return { status: 200, body: kept.reply };
		const { tree, problems } = deps.load(dir);
		const reply = cardsReply(tree, problems);
		kept = { dir, stamp, reply };
		return { status: 200, body: reply };
	};
}

export const cardsFor = createCardsAnswerer({
	load: checkLoaded,
	stamp: stampOf,
});

export function daysAhead(env: Record<string, string | undefined>): number {
	const asked = env.RAREBIT_DAYS;
	if (asked === undefined || asked === '') return 3;
	if (!/^\d+$/.test(asked) || Number(asked) > 60)
		throw new Error('RAREBIT_DAYS must be a whole number from 0 to 60');
	return Number(asked);
}

export function contentPlugin(): Plugin {
	let said = false;
	const mode = () => contentMode(process.env, existsSync(`${DIR}/days.json`));
	const say = (
		log: (line: string) => void,
		chosen: Mode,
		load: () => { tree: Tree } = () => checkLoaded(DIR),
	) => {
		if (said) return;
		said = true;
		log(
			chosen === 'test'
				? 'content: test rounds'
				: `content: ${load().tree.days?.batches.flatMap((b) => b.days).length ?? 0} days from content/`,
		);
	};
	return {
		name: 'rarebit-content',
		configureServer(server) {
			const chosen = mode();
			say((line) => server.config.logger.info(line), chosen);
			server.middlewares.use((req, res, next) => {
				let cards: ReturnType<typeof cardsFor>;
				try {
					cards = cardsFor(
						req.url ?? '',
						DIR,
						req.method,
						req.socket.remoteAddress,
					);
				} catch (error) {
					const message =
						error instanceof Error ? error.message : String(error);
					server.config.logger.error(message);
					res.statusCode = 500;
					res.setHeader('Content-Type', 'text/plain; charset=utf-8');
					res.setHeader('Cache-Control', 'no-store');
					res.end(message);
					return;
				}
				if (cards !== null) {
					res.statusCode = cards.status;
					res.setHeader('Cache-Control', 'no-store');
					if (cards.status === 403) {
						res.setHeader('Content-Type', 'text/plain; charset=utf-8');
						res.end(cards.body);
					} else {
						res.setHeader('Content-Type', 'application/json; charset=utf-8');
						res.end(
							req.method === 'HEAD' ? undefined : JSON.stringify(cards.body),
						);
					}
					return;
				}
				let answer: ReturnType<typeof answerFor>;
				try {
					answer = answerFor(req.url ?? '', chosen, DIR, req.method);
				} catch (error) {
					const message =
						error instanceof Error ? error.message : String(error);
					server.config.logger.error(message);
					res.statusCode = 500;
					res.setHeader('Content-Type', 'text/plain; charset=utf-8');
					res.setHeader('Cache-Control', 'no-store');
					res.end(message);
					return;
				}
				if (answer === null) {
					next();
					return;
				}
				res.statusCode = answer.status;
				res.setHeader('Cache-Control', 'no-store');
				if (answer.status === 200) {
					res.setHeader('Content-Type', 'application/octet-stream');
					res.end(answer.body);
				} else res.end();
			});
		},
		generateBundle() {
			const chosen = mode();
			const ahead = daysAhead(process.env);
			let loaded: ReturnType<typeof checkLoaded> | null = null;
			const load = () => {
				loaded ??= checkLoaded(DIR);
				return loaded;
			};
			say((line) => this.info(line), chosen, load);
			const today = new Date().toISOString().slice(0, 10);
			const files = daysFiles(chosen, DIR, windowOf(today, ahead), {
				load,
				build: buildDay,
			});
			for (const [fileName, source] of Object.entries(files))
				this.emitFile({ type: 'asset', fileName, source });
		},
	};
}
