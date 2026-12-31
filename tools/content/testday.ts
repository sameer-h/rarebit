import { readFileSync } from 'node:fs';
import type { TestPrompt } from '../../src/content/fixture.ts';
import type { Round } from '../../src/core/types.ts';
import { encode, filesOf } from './daily.ts';
import { type Packed, packSource } from './pack.ts';

interface Lines {
	help?: string;
	about?: Record<string, string>;
	links?: Record<string, string>;
	picks?: string[];
}

const read = <T>(path: string): T =>
	JSON.parse(readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8'));

export function testPacked(round: Round): Packed[] {
	const names = read<Record<Round, string[]>>('tests/fixtures/round.json')[
		round
	];
	const prompts = read<Record<string, TestPrompt>>(
		'tests/fixtures/match/prompts.json',
	);
	const lines = read<Record<string, Lines>>(
		'tests/fixtures/content/lines.json',
	);
	return names.map((name) => {
		const file = Object.hasOwn(prompts, name) ? prompts[name] : undefined;
		if (file === undefined) throw new Error(`unknown test prompt ${name}`);
		const own = Object.hasOwn(lines, name) ? (lines[name] ?? {}) : {};
		return packSource({
			id: name,
			round,
			text: file.text,
			help: round === 'hard' ? null : (own.help ?? null),
			source: file.match,
			about: own.about ?? {},
			links: own.links ?? {},
			picks: own.picks ?? [],
		});
	});
}

export function testDay(
	day: string,
	round: Round,
): { play: Uint8Array; reveal: Uint8Array } {
	const { play, reveal } = filesOf(day, round, testPacked(round));
	return { play: encode(play, 'play'), reveal: encode(reveal, 'reveal') };
}
