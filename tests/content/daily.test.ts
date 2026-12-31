import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import {
	type DailyPorts,
	dailyContent,
	dailyPath,
} from '../../src/content/daily.ts';
import type { RevealFile } from '../../src/content/file.ts';
import { dayKey } from '../../src/core/day.ts';
import { ROUNDS } from '../../src/core/types.ts';
import { summaryOf } from '../../src/game/views.ts';
import { decode, encode } from '../../tools/content/daily.ts';
import { testDay } from '../../tools/content/testday.ts';
import { setup } from '../game/helpers.ts';

const DAY = 20_805;
const key = dayKey(DAY);

function ports(
	over: Partial<Record<string, Uint8Array | null | 'throw'>> = {},
): DailyPorts {
	const files: Record<string, Uint8Array | null | 'throw'> = {};
	for (const round of ROUNDS) {
		const built = testDay(key, round);
		files[dailyPath(DAY, round, 'play')] = built.play;
		files[dailyPath(DAY, round, 'reveal')] = built.reveal;
	}
	Object.assign(files, over);
	return {
		bytes: async (path) => {
			const found = Object.hasOwn(files, path) ? (files[path] ?? null) : null;
			if (found === 'throw') throw new Error('offline');
			return found;
		},
		gunzip: async (bytes) => new Uint8Array(gunzipSync(bytes)),
	};
}

test('a day is asked for by its date', () => {
	assert.equal(dailyPath(DAY, 'hard', 'reveal'), `d/${key}/hard.reveal.bin`);
});

test("a round's file gives its cards, a judge, lines and picks", async () => {
	const play = await dailyContent(ports()).play('standard', DAY);
	assert.ok(play);
	assert.equal(play.prompts.length, 6);
	assert.equal(play.prompts[0]?.text, 'Name a programming language');
	const verdict = await play.judge.judge(0, 'pyhton');
	assert.equal(verdict.kind, 'confirm');
	assert.equal((await play.judge.judge(9, 'x')).kind, 'reject');
	assert.equal(typeof play.about(0, 'java'), 'string');
	assert.equal(play.about(0, 'nobody'), null);
	assert.equal(play.about(0, 'constructor'), null);
	assert.equal(play.pick(0, 'constructor'), false);
	assert.equal(play.about(9, 'java'), null);
});

test('the list file gives every answer and the best known of each level', async () => {
	const reveal = await dailyContent(ports()).reveal('hard', DAY);
	assert.equal(reveal?.answers.length, 6);
	assert.equal(reveal?.known[0]?.length, 7);
});

test('a list file from another build than the play file is not shown', async () => {
	const reveal = decode(
		testDay(key, 'standard').reveal,
		key,
		'standard',
		'reveal',
	) as RevealFile;
	const other = { ...reveal, prompts: [...reveal.prompts].reverse() };
	const path = dailyPath(DAY, 'standard', 'reveal');
	const source = dailyContent(ports({ [path]: encode(other, 'reveal') }));
	assert.ok(await source.play('standard', DAY));
	assert.equal(await source.reveal('standard', DAY), null);
	const alone = dailyContent(ports({ [path]: encode(other, 'reveal') }));
	assert.ok(await alone.reveal('standard', DAY));
});

test('a missing, cut, garbled or wrong-day file is no content, and a failed fetch is an error', async () => {
	const path = dailyPath(DAY, 'standard', 'play');
	const good = testDay(key, 'standard').play;
	const other = testDay(dayKey(DAY + 1), 'standard').play;
	for (const bad of [
		null,
		good.slice(0, 50),
		new Uint8Array(200),
		other,
		new Uint8Array(0),
	])
		assert.equal(
			await dailyContent(ports({ [path]: bad })).play('standard', DAY),
			null,
		);
	assert.equal(await dailyContent(ports()).play('standard', DAY + 1), null);
	await assert.rejects(
		dailyContent(ports({ [path]: 'throw' })).play('standard', DAY),
		/offline/,
	);
});

test('a whole round plays from the files as it did from the test data', async () => {
	const t = setup({ content: dailyContent(ports()), today: DAY });
	await t.game.open();
	await t.game.start('standard', false);
	for (let i = 0; i < 6; i++) {
		await t.answer('standard', 1);
		await t.game.dismiss('standard');
	}
	assert.equal(t.game.slot('standard').status, 'done');
	assert.equal(t.game.slot('standard').record?.total, 6);
	assert.equal(summaryOf(t.game.slot('standard'))?.list, 'ready');
});

test('a round finished while the list cannot be fetched still has its summary', async () => {
	const t = setup({
		content: dailyContent(ports({ [dailyPath(DAY, 'hard', 'reveal')]: null })),
		today: DAY,
	});
	await t.game.open();
	await t.game.start('hard', true);
	for (let i = 0; i < 6; i++) {
		await t.game.send('hard', { type: 'skip' });
		await t.game.dismiss('hard');
	}
	const summary = summaryOf(t.game.slot('hard'));
	assert.equal(summary?.list, 'missing');
	assert.deepEqual(summary?.prompts, []);
	assert.match(summary?.share ?? '', /0\/48/);
});

test('the test rounds are fetched from a path of their own, and decode the same', async () => {
	assert.equal(dailyPath(DAY, 'hard', 'play', 't'), `t/${key}/hard.play.bin`);
	assert.equal(dailyPath(DAY, 'hard', 'play', 'd'), `d/${key}/hard.play.bin`);
	const asked: string[] = [];
	const base = ports();
	const source = dailyContent(
		{
			bytes: async (path) => {
				asked.push(path);
				return base.bytes(path.replace(/^t\//, 'd/'));
			},
			gunzip: base.gunzip,
		},
		't',
	);
	assert.ok(await source.play('standard', DAY));
	assert.ok(await source.reveal('standard', DAY));
	assert.deepEqual(asked, [
		`t/${key}/standard.play.bin`,
		`t/${key}/standard.reveal.bin`,
	]);
});
