import { readFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { parseArgs } from 'node:util';
import { fixtureContent, type TestPrompt } from '../src/content/fixture.ts';
import type { Stamp } from '../src/core/clock.ts';
import { createDriver, type PlayerEvent } from '../src/core/driver.ts';
import { clockOf, type Effect, type RoundState } from '../src/core/round.ts';
import { openSave } from '../src/core/save.ts';
import { glyphOf } from '../src/core/score.ts';
import { shareText } from '../src/core/share.ts';
import { ROUNDS, type Round } from '../src/core/types.ts';
import type { Judge } from '../src/ports/judge.ts';
import type { KeyValueStore } from '../src/ports/store.ts';
import { strings } from '../src/theme.ts';

export type ScriptStep =
	| { wait: number }
	| { type: string }
	| { enter: true }
	| { pick: string }
	| { skip: true };

interface Session {
	send(event: PlayerEvent): Promise<void>;
	state(): RoundState | null;
	choices(): string[];
	secondsLeft(): number | null;
}

const PROMPTS_PATH = 'tests/fixtures/match/prompts.json';
const ROUND_PATH = 'tests/fixtures/round.json';
const DAY_MS = 86_400_000;

function memoryStore(): KeyValueStore {
	const data = new Map<string, string>();
	return {
		getItem: (key) => data.get(key) ?? null,
		setItem: (key, value) => {
			data.set(key, value);
		},
		removeItem: (key) => {
			data.delete(key);
		},
	};
}

function readJson(path: string): unknown {
	return JSON.parse(readFileSync(path, 'utf8'));
}

interface Loaded {
	texts: string[];
	hints: ({ first: string; letters: number } | null)[];
	infos: { id: string; words: number }[];
	judge: Judge;
}

async function loadRound(round: Round): Promise<Loaded> {
	const prompts = readJson(PROMPTS_PATH) as Record<string, TestPrompt>;
	const rounds = readJson(ROUND_PATH) as Record<Round, string[]>;
	const play = await fixtureContent(rounds, prompts).play(round, 0);
	if (play === null) throw new Error(`no test prompts for ${round}`);
	return {
		texts: play.prompts.map((p) => p.text),
		hints: play.prompts.map((p) => p.hint),
		infos: play.prompts.map((p) => ({ id: p.id, words: p.words })),
		judge: play.judge,
	};
}

function linesOf(
	effect: Effect,
	state: RoundState,
	texts: string[],
	hints: Loaded['hints'],
	number: number,
): string[] {
	switch (effect.type) {
		case 'shown':
			return [`Q${effect.prompt + 1} ${texts[effect.prompt] ?? ''}`];
		case 'ask':
			return [`? ${effect.answer.label}`];
		case 'choose':
			return [`? ${effect.answers.map((a) => a.label).join(' / ')}`];
		case 'explain':
			return [
				`! ${effect.reason}${Math.round(effect.gaveBackMs) > 0 ? ` (+${Math.round(effect.gaveBackMs)} ms)` : ''}`,
			];
		case 'rejected':
			return [`x ${effect.input}`];
		case 'hint': {
			const hint = hints[state.results.length];
			if (hint === null || hint === undefined) return [];
			return [`hint: ${hint.first}, ${hint.letters} letters`];
		}
		case 'locked': {
			const r = effect.result;
			if (r.kind === 'miss') return ['= miss ·'];
			return [
				`= ${r.label} · ${r.bits} ${glyphOf(r.bits)}${r.corrected ? ` (${r.typed})` : ''}`,
			];
		}
		case 'stage':
			return [`stage ${effect.to}`];
		case 'finished': {
			const bits = state.results.map((r) => (r.kind === 'answer' ? r.bits : 0));
			return [
				`${effect.total}/${bits.length * 8} · ${effect.rank}-bit`,
				...shareText({
					name: strings.name,
					number,
					round: strings.roundName[state.round],
					bits,
					relaxed: state.relaxed ? strings.relaxedMark : null,
				}).split('\n'),
			];
		}
		default:
			return [];
	}
}

async function openSession(options: {
	round: Round;
	relaxed: boolean;
	number: number;
	now: () => Stamp;
	emit: (lines: string[]) => void;
}): Promise<{ session: Session; begin(): Promise<void> }> {
	const { round, relaxed, number, now, emit } = options;
	const { texts, hints, infos, judge } = await loadRound(round);
	const driver = createDriver({
		round,
		clock: { now },
		judge,
		save: openSave(memoryStore()),
		onEffect: (effect, state) => {
			emit(linesOf(effect, state, texts, hints, number));
		},
		onError: (error) => {
			console.error(error instanceof Error ? error.message : String(error));
		},
	});
	const send = async (event: PlayerEvent) => {
		await driver.send(event);
		while (driver.state?.phase === 'locked')
			await driver.send({ type: 'next' });
	};
	const session: Session = {
		send,
		state: () => driver.state,
		choices: () => {
			const pending = driver.state?.live?.pending;
			return pending?.kind === 'choose' ? pending.answers.map((a) => a.id) : [];
		},
		secondsLeft: () => {
			const state = driver.state;
			if (state === null) return null;
			const ms = clockOf(state, now()).remainingMs;
			return ms === null ? null : Math.ceil(ms / 1000);
		},
	};
	return {
		session,
		begin: async () => {
			await driver.start(number, relaxed, infos);
			while (driver.state?.phase === 'locked')
				await driver.send({ type: 'next' });
		},
	};
}

function checkStep(step: unknown): void {
	const bad = (): never => {
		throw new Error(`unknown script step ${JSON.stringify(step)}`);
	};
	if (typeof step !== 'object' || step === null || Array.isArray(step)) bad();
	const entries = Object.entries(step as Record<string, unknown>);
	const [entry] = entries;
	if (entries.length !== 1 || entry === undefined) bad();
	if (entry === undefined) return;
	const [key, value] = entry;
	const ok =
		(key === 'wait' &&
			typeof value === 'number' &&
			Number.isFinite(value) &&
			value >= 0) ||
		(key === 'type' && typeof value === 'string') ||
		(key === 'pick' && typeof value === 'string') ||
		((key === 'enter' || key === 'skip') && value === true);
	if (!ok) bad();
}

export async function playScript(options: {
	round: Round;
	relaxed?: boolean;
	steps: ScriptStep[];
	number?: number;
}): Promise<string[]> {
	for (const step of options.steps) checkStep(step);
	const out: string[] = [];
	let wall = DAY_MS * 20_000;
	let mono = 0;
	const now = (): Stamp => ({ wall, mono, session: 'script' });
	const { session, begin } = await openSession({
		round: options.round,
		relaxed: options.relaxed ?? false,
		number: options.number ?? 12,
		now,
		emit: (lines) => out.push(...lines),
	});
	await begin();
	for (const step of options.steps) {
		if ('wait' in step) {
			wall += step.wait;
			mono += step.wait;
			await session.send({ type: 'tick' });
		} else if ('type' in step) {
			await session.send({ type: 'typed', draft: step.type });
		} else if ('enter' in step) {
			await session.send({ type: 'submit' });
		} else if ('pick' in step) {
			await session.send({ type: 'pick', id: step.pick });
		} else {
			await session.send({ type: 'skip' });
		}
	}
	return out;
}

async function playByHand(round: Round, relaxed: boolean): Promise<void> {
	const origin = Date.now();
	const now = (): Stamp => ({
		wall: Date.now(),
		mono: performance.now(),
		session: `hand-${origin}`,
	});
	const { session, begin } = await openSession({
		round,
		relaxed,
		number: Math.floor(origin / DAY_MS),
		now,
		emit: (lines) => {
			for (const line of lines) console.log(line);
		},
	});
	const rl = createInterface({ input: process.stdin });
	const showClock = () => {
		const left = session.secondsLeft();
		if (left !== null) console.log(`  ${left}s left`);
	};
	let shownCount = 0;
	const handle = async (event: PlayerEvent) => {
		await session.send(event);
		const state = session.state();
		const count = state?.results.length ?? 0;
		if (count !== shownCount) {
			shownCount = count;
			if (state?.phase !== 'done') showClock();
		}
		if (state?.phase === 'done') {
			clearInterval(ticker);
			rl.close();
		}
	};
	const ticker = setInterval(() => {
		handle({ type: 'tick' }).catch((error: unknown) => {
			console.error(error instanceof Error ? error.message : String(error));
		});
	}, 250);
	try {
		await begin();
		showClock();
		for await (const line of rl) {
			if (session.state()?.phase === 'done') break;
			const text = line.trim();
			const choice = Number(text);
			const ids = session.choices();
			if (text === '/skip') await handle({ type: 'skip' });
			else if (
				text !== '' &&
				Number.isInteger(choice) &&
				ids[choice - 1] !== undefined
			) {
				await handle({ type: 'pick', id: ids[choice - 1] ?? '' });
			} else {
				if (text !== '') await handle({ type: 'typed', draft: line });
				await handle({ type: 'submit' });
			}
			if (session.state()?.phase === 'done') break;
		}
		rl.close();
	} finally {
		clearInterval(ticker);
	}
}

function fail(message: string): never {
	console.error(message);
	process.exit(1);
}

async function main(): Promise<void> {
	let values: { round?: string; relaxed?: boolean; script?: string };
	try {
		values = parseArgs({
			options: {
				round: { type: 'string' },
				relaxed: { type: 'boolean' },
				script: { type: 'string' },
			},
		}).values;
	} catch (error) {
		return fail(error instanceof Error ? error.message : String(error));
	}
	const round = ROUNDS.find((r) => r === values.round);
	if (round === undefined)
		return fail(
			`unknown round ${values.round ?? '(none)'}; use standard or hard`,
		);
	const relaxed = values.relaxed === true;
	if (values.script === undefined) return playByHand(round, relaxed);
	let steps: ScriptStep[];
	try {
		const parsed = readJson(values.script);
		if (!Array.isArray(parsed)) return fail('script must be a JSON array');
		steps = parsed as ScriptStep[];
	} catch (error) {
		return fail(
			`cannot read script ${values.script}: ${error instanceof Error ? error.message.split('\n')[0] : String(error)}`,
		);
	}
	let lines: string[];
	try {
		lines = await playScript({ round, relaxed, steps });
	} catch (error) {
		return fail(error instanceof Error ? error.message : String(error));
	}
	for (const line of lines) console.log(line);
}

if (import.meta.main) await main();
