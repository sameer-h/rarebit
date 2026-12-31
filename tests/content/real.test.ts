import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import {
	type DailyPorts,
	dailyContent,
	dailyPath,
} from '../../src/content/daily.ts';
import { isPlayFile, isRevealFile } from '../../src/content/file.ts';
import { dayKey, parseDayKey } from '../../src/core/day.ts';
import {
	type Candidate,
	createMatcher,
	type Verdict,
} from '../../src/core/match/judge.ts';
import { ROUNDS } from '../../src/core/types.ts';
import type { Listed, PromptCard } from '../../src/ports/content.ts';
import { buildDay, dayOf, decode } from '../../tools/content/daily.ts';
import { packPrompt } from '../../tools/content/pack.ts';
import { checkContent } from '../../tools/content/rules.ts';
import { loadTree } from '../../tools/content/shape.ts';
import { showProblem } from '../../tools/content/tree.ts';

const HIDDEN_REASONS_ALLOWED: readonly string[] = [];

test('the real content tree has no problems', () => {
	assert.deepEqual(checkContent('content').map(showProblem), []);
});

test('every known wrong answer of a ready prompt is explained during play', () => {
	const { tree } = loadTree('content');
	for (const prompt of tree.prompts) {
		if (prompt.status !== 'ready') continue;
		const hidden = prompt.invalid.filter((w) => !w.duringPlay);
		if (!HIDDEN_REASONS_ALLOWED.includes(prompt.id)) {
			assert.deepEqual(
				hidden.map((w) => w.id),
				[],
				`${prompt.id} has reasons no player sees`,
			);
		}
		const judge = createMatcher(packPrompt(tree, prompt).match);
		for (const wrong of prompt.invalid) {
			if (!wrong.duringPlay) continue;
			for (const form of wrong.forms) {
				assert.deepEqual(
					judge(form),
					{
						kind: 'invalid',
						id: wrong.id,
						reason: wrong.reason,
						duringPlay: true,
					},
					`${prompt.id}: "${form}"`,
				);
			}
		}
	}
});

test('on the sorting prompt, "binary tree sort" is Tree sort and "binary tree" is a known wrong answer', () => {
	const { tree } = loadTree('content');
	const prompt = tree.prompts.find((p) => p.id === 'h-sorting-algorithm');
	if (prompt === undefined) return;
	const judge = createMatcher(packPrompt(tree, prompt).match);
	const sort = judge('binary tree sort');
	assert.equal(
		sort.kind === 'accept' ? sort.answer.id : sort.kind,
		'tree-sort',
	);
	const structure = judge('binary tree');
	assert.equal(
		structure.kind === 'invalid' ? structure.id : structure.kind,
		'data-structures',
	);
});

test('the dates already played keep the questions they were played with', () => {
	const { tree } = loadTree('content');
	const days = tree.days;
	assert.notEqual(days, null, 'there is no days file');
	if (days === null) return;
	const from = parseDayKey('2026-12-19') ?? Number.NaN;
	assert.equal(
		Array.from('bacdefgbacdefg', (_, i) =>
			dayOf(days, dayKey(from + i)).id.replace('pilot-', ''),
		).join(''),
		'bacdefgbacdefg',
	);
});

test('no answer is the jackpot of two questions less than a week apart', () => {
	const { tree } = loadTree('content');
	const batches = tree.days?.batches ?? [];
	const eggs = new Map(tree.prompts.map((p) => [p.id, p.eggs]));
	const first = parseDayKey(batches[0]?.from ?? '') ?? Number.NaN;
	const last = parseDayKey(batches.at(-1)?.from ?? '') ?? Number.NaN;
	const turn = batches.reduce((sum, b) => sum + b.days.length, 0);
	const seen = new Map<string, { at: number; prompt: string }>();
	const repeats = new Set<string>();
	for (let at = first; at < last + turn + 7; at++) {
		const day = dayOf({ batches }, dayKey(at));
		for (const prompt of [...day.standard, ...day.hard])
			for (const egg of eggs.get(prompt) ?? []) {
				const before = seen.get(egg);
				if (before !== undefined && at - before.at < 7)
					repeats.add(`${egg}: ${before.prompt}, then ${prompt}`);
				seen.set(egg, { at, prompt });
			}
	}
	assert.deepEqual([...repeats], []);
});

const DAILY_LIMIT = 200 * 1024;

test('every real day plays: its files are valid, small, and judge every answer as the list says', async () => {
	const { tree } = loadTree('content');
	const days = tree.days;
	assert.notEqual(days, null, 'there is no days file');
	if (days === null) return;
	const all = days.batches.flatMap((batch) =>
		batch.days.map((entry, i) => ({
			entry,
			day: (parseDayKey(batch.from) ?? Number.NaN) + i,
		})),
	);
	for (const { entry, day } of all) {
		const key = dayKey(day);
		for (const round of ROUNDS) {
			const built = buildDay(tree, key, round);
			assert.ok(built.play.length < DAILY_LIMIT, `${key} ${round} play size`);
			assert.ok(
				built.reveal.length < DAILY_LIMIT,
				`${key} ${round} reveal size`,
			);
			assert.ok(isPlayFile(decode(built.play, key, round, 'play'), key, round));
			assert.ok(
				isRevealFile(decode(built.reveal, key, round, 'reveal'), key, round),
			);
			const served = new Map<string, Uint8Array>([
				[dailyPath(day, round, 'play'), built.play],
				[dailyPath(day, round, 'reveal'), built.reveal],
			]);
			const ports: DailyPorts = {
				bytes: async (path) => served.get(path) ?? null,
				gunzip: async (bytes) => new Uint8Array(gunzipSync(bytes)),
			};
			const source = dailyContent(ports);
			const play = await source.play(round, day);
			const reveal = await source.reveal(round, day);
			assert.notEqual(play, null, `${key} ${round} play`);
			assert.notEqual(reveal, null, `${key} ${round} reveal`);
			if (play === null || reveal === null) continue;
			assert.deepEqual(
				play.prompts.map((p) => p.id),
				entry[round],
			);
			for (const [at, id] of entry[round].entries()) {
				const prompt = tree.prompts.find((p) => p.id === id);
				assert.notEqual(prompt, undefined, id);
				if (prompt === undefined) continue;
				const card: PromptCard | undefined = play.prompts[at];
				const listed: Listed[] = reveal.answers[at] ?? [];
				assert.ok(listed.length >= 16, `${id} has ${listed.length} answers`);
				for (const answer of listed) {
					const verdict: Verdict = await play.judge.judge(at, answer.label);
					const got: Candidate | null =
						verdict.kind === 'accept' ? verdict.answer : null;
					assert.equal(got?.id, answer.id, `${id}: "${answer.label}"`);
					assert.equal(got?.bits, answer.bits, `${id}: "${answer.label}" bits`);
					assert.equal(
						play.pick(at, answer.id),
						answer.pick,
						`${id}: ${answer.id} pick`,
					);
				}
				for (const egg of prompt.eggs)
					assert.equal(
						listed.find((a) => a.id === egg)?.bits,
						8,
						`${id}: egg ${egg}`,
					);
				for (const pick of prompt.picks)
					assert.equal(
						listed.find((a) => a.id === pick)?.pick,
						true,
						`${id}: pick ${pick}`,
					);
				if (round === 'standard') {
					assert.ok((card?.help ?? '') !== '', `${id} help line`);
					assert.match(
						card?.hint?.first ?? '',
						/^[\p{L}\p{N}]$/u,
						`${id} hint`,
					);
				} else {
					assert.equal(card?.help, null, `${id} help line`);
					assert.equal(card?.hint, null, `${id} hint`);
				}
			}
		}
	}
});
