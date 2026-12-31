import { readFileSync } from 'node:fs';
import {
	firstWorth,
	fixtureContent,
	type TestPrompt,
} from '../../src/content/fixture.ts';
import type { Stamp } from '../../src/core/clock.ts';
import type { Round } from '../../src/core/types.ts';
import type { Hands } from '../../src/game/script.ts';
import { createGame, type Game } from '../../src/game/session.ts';
import { type PromptView, promptOf, summaryOf } from '../../src/game/views.ts';
import type { ContentSource } from '../../src/ports/content.ts';
import { memoryStore } from '../core/save-helpers.ts';

export const prompts = JSON.parse(
	readFileSync('tests/fixtures/match/prompts.json', 'utf8'),
) as Record<string, TestPrompt>;
export const rounds = JSON.parse(
	readFileSync('tests/fixtures/round.json', 'utf8'),
) as Record<Round, string[]>;

export function fakeClock() {
	let wall = 1_000_000;
	let mono = 5000;
	let session = 's1';
	return {
		now: (): Stamp => ({ wall, mono, session }),
		advance(ms: number) {
			wall += ms;
			mono += ms;
		},
		reload() {
			session = `${session}+`;
			mono = 0;
		},
	};
}

export function setup(
	over: {
		store?: ReturnType<typeof memoryStore>;
		content?: ContentSource;
		today?: number;
	} = {},
) {
	const store = over.store ?? memoryStore();
	const content = over.content ?? fixtureContent(rounds, prompts);
	const clock = fakeClock();
	let day = over.today ?? 20_804;
	const make = () => createGame({ store, clock, content, today: () => day });
	const game = make();

	async function answerOn(
		on: Game,
		round: Round,
		bits: number,
	): Promise<number> {
		const state = on.slot(round).state;
		const index = state?.results.length ?? 0;
		const reveal = await content.reveal(round, state?.day ?? day);
		const input = reveal === null ? '' : firstWorth(reveal, index, bits);
		await on.send(round, { type: 'typed', draft: input });
		await on.send(round, { type: 'submit' });
		const result = on.slot(round).state?.results[index];
		return result?.kind === 'answer' ? result.bits : 0;
	}

	return {
		game,
		store,
		clock,
		setToday(next: number) {
			day = next;
		},
		async reopen(): Promise<Game> {
			const again = make();
			await again.open();
			return again;
		},
		answer: (round: Round, bits: number) => answerOn(game, round, bits),
		answerOn,
	};
}

export function gameHands(game: Game, round: Round): Hands {
	return {
		choose: () => {},
		start: async (step) => {
			await game.start(round, step.relaxed);
		},
		type: (step) => game.send(round, { type: 'typed', draft: step.text }),
		enter: () => game.send(round, { type: 'submit' }),
		pick: async (step) => {
			const pending = game.slot(round).state?.live?.pending;
			const offered =
				pending?.kind === 'choose'
					? pending.answers.find((a) => a.label === step.label)
					: undefined;
			if (offered === undefined) throw new Error(`no choice ${step.label}`);
			await game.send(round, { type: 'pick', id: offered.id });
		},
		skip: () => game.send(round, { type: 'skip' }),
		key: () => {},
		next: () => game.dismiss(round),
	};
}

export const JAVA_LINE =
	'A line about Java, long enough to pass every rule there is';

export function lined(over: { links?: Record<string, string> } = {}) {
	const content = fixtureContent(rounds, {
		...prompts,
		languages: {
			...(prompts.languages as TestPrompt),
			about: { java: JAVA_LINE },
			picks: ['c'],
			links: over.links,
		},
	});
	const t = setup({ content });
	let last: Round = 'standard';

	function firstWorth(round: Round, index: number, bits: number): string {
		const name = rounds[round][index] ?? '';
		const file = Object.hasOwn(prompts, name) ? prompts[name] : undefined;
		const labels = (file?.match.answers ?? [])
			.filter((a) => a.bits === bits)
			.map((a) => a.label)
			.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
		return labels[0] ?? '';
	}

	function prompt(): PromptView {
		const view = promptOf(t.game.slot(last), t.clock.now(), null);
		if (view === null) throw new Error('no prompt on show');
		return view;
	}

	async function type(round: Round, text: string) {
		last = round;
		await t.game.send(round, { type: 'typed', draft: text });
		await t.game.send(round, { type: 'submit' });
	}

	return {
		...t,
		prompt,
		type,
		firstWorth,
		async playTo8(round: Round): Promise<PromptView> {
			await t.game.start(round, true);
			await type(round, firstWorth(round, 0, 8));
			return prompt();
		},
		async finish(round: Round, plan: readonly (number | 'skip')[]) {
			last = round;
			await t.game.start(round, true);
			for (const [i, step] of plan.entries()) {
				if (step === 'skip') await t.game.send(round, { type: 'skip' });
				else await type(round, firstWorth(round, i, step));
				await t.game.dismiss(round);
			}
			return summaryOf(t.game.slot(round));
		},
	};
}
