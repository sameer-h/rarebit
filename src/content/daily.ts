import { dayKey } from '../core/day.ts';
import { createMatcher } from '../core/match/judge.ts';
import type { Round } from '../core/types.ts';
import type {
	ContentSource,
	PlayContent,
	RevealContent,
} from '../ports/content.ts';
import { isPlayFile, isRevealFile } from './file.ts';
import { type FileKind, scramble, seedOf } from './scramble.ts';

export interface DailyPorts {
	bytes(path: string): Promise<Uint8Array | null>;
	gunzip(bytes: Uint8Array): Promise<Uint8Array>;
}

export type DailyRoot = 'd' | 't';

export function dailyPath(
	day: number,
	round: Round,
	kind: FileKind,
	root: DailyRoot = 'd',
): string {
	return `${root}/${dayKey(day)}/${round}.${kind}.bin`;
}

export function dailyContent(
	ports: DailyPorts,
	root: DailyRoot = 'd',
): ContentSource {
	const seen = new Map<string, string[]>();

	async function read(
		round: Round,
		day: number,
		kind: FileKind,
	): Promise<unknown> {
		const bytes = await ports.bytes(dailyPath(day, round, kind, root));
		if (bytes === null) return null;
		try {
			const key = dayKey(day);
			const plain = await ports.gunzip(
				scramble(bytes, seedOf(key, round, kind)),
			);
			return JSON.parse(new TextDecoder().decode(plain));
		} catch {
			return null;
		}
	}

	return {
		play: async (round, day): Promise<PlayContent | null> => {
			const value = await read(round, day, 'play');
			const key = dayKey(day);
			if (!isPlayFile(value, key, round)) return null;
			let matchers: ReturnType<typeof createMatcher>[];
			try {
				matchers = value.prompts.map((p) => createMatcher(p.match));
			} catch {
				return null;
			}
			seen.set(
				`${round}/${key}`,
				value.prompts.map((p) => p.card.id),
			);
			return {
				prompts: value.prompts.map((p) => p.card),
				about: (prompt, id) => {
					const lines = value.prompts[prompt]?.about;
					return lines !== undefined && Object.hasOwn(lines, id)
						? (lines[id] ?? null)
						: null;
				},
				pick: (prompt, id) =>
					value.prompts[prompt]?.picks.includes(id) ?? false,
				judge: {
					judge: (prompt, input) => {
						const match = matchers[prompt];
						return match === undefined
							? { kind: 'reject', why: 'no-match' }
							: match(input);
					},
				},
			};
		},
		reveal: async (round, day): Promise<RevealContent | null> => {
			const value = await read(round, day, 'reveal');
			const key = dayKey(day);
			if (!isRevealFile(value, key, round)) return null;
			const played = seen.get(`${round}/${key}`);
			const ids = value.prompts.map((p) => p.id);
			if (
				played !== undefined &&
				(played.length !== ids.length || played.some((id, i) => id !== ids[i]))
			)
				return null;
			return {
				answers: value.prompts.map((p) => p.answers),
				known: value.prompts.map((p) => p.known),
			};
		},
	};
}
