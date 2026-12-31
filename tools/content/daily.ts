import { gunzipSync, gzipSync } from 'node:zlib';
import type { PlayFile, RevealFile } from '../../src/content/file.ts';
import { type FileKind, scramble, seedOf } from '../../src/content/scramble.ts';
import { parseDayKey } from '../../src/core/day.ts';
import { CompileError } from '../../src/core/match/compile.ts';
import type { Round } from '../../src/core/types.ts';
import { type Packed, packPrompt } from './pack.ts';
import type { DayEntry, DaysFile, Tree } from './types.ts';

export function filesOf(
	day: string,
	round: Round,
	packed: Packed[],
): { play: PlayFile; reveal: RevealFile } {
	return {
		play: {
			v: 1,
			day,
			round,
			prompts: packed.map((p) => ({
				card: p.card,
				match: p.match,
				about: p.about,
				picks: p.picks,
			})),
		},
		reveal: {
			v: 1,
			day,
			round,
			prompts: packed.map((p) => ({
				id: p.card.id,
				answers: p.listed,
				known: p.known,
			})),
		},
	};
}

export function encode(
	file: PlayFile | RevealFile,
	kind: FileKind,
): Uint8Array {
	const zipped = gzipSync(Buffer.from(JSON.stringify(file)), { level: 9 });
	return scramble(new Uint8Array(zipped), seedOf(file.day, file.round, kind));
}

export function decode(
	bytes: Uint8Array,
	day: string,
	round: Round,
	kind: FileKind,
): unknown {
	const plain = scramble(bytes, seedOf(day, round, kind));
	return JSON.parse(gunzipSync(plain).toString('utf8'));
}

export function dayOf(days: DaysFile, day: string): DayEntry {
	const at = parseDayKey(day) ?? Number.NaN;
	const batches = days.batches.map((b) => ({
		from: parseDayKey(b.from) ?? Number.NaN,
		days: b.days,
	}));
	const begun = batches.filter((b) => b.from <= at);
	const turns = begun.length > 0 ? begun.toReversed() : batches.slice(0, 1);
	const order = turns.flatMap((b) => b.days);
	const n = order.length;
	const since = at - (turns[0]?.from ?? Number.NaN);
	const found = order[((since % n) + n) % n];
	if (found === undefined) throw new Error(`no day for ${day}`);
	return found;
}

export function buildDay(
	tree: Tree,
	day: string,
	round: Round,
): { play: Uint8Array; reveal: Uint8Array } {
	if (tree.days === null) throw new Error('there is no days file');
	const ids = dayOf(tree.days, day)[round];
	const problems: string[] = [];
	const packed: Packed[] = [];
	for (const id of ids) {
		const prompt = tree.prompts.find((p) => p.id === id);
		if (prompt === undefined) {
			problems.push(`${id}: no such prompt`);
			continue;
		}
		if (prompt.status !== 'ready') {
			problems.push(`${id}: the prompt is ${prompt.status}, not ready`);
			continue;
		}
		try {
			packed.push(packPrompt(tree, prompt));
		} catch (error) {
			if (error instanceof CompileError) {
				for (const line of error.problems) problems.push(`${id}: ${line}`);
			} else {
				problems.push(error instanceof Error ? error.message : String(error));
			}
		}
	}
	if (problems.length > 0) {
		throw new Error(problems.join('\n'));
	}
	const { play, reveal } = filesOf(day, round, packed);
	return { play: encode(play, 'play'), reveal: encode(reveal, 'reveal') };
}
