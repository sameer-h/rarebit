import assert from 'node:assert/strict';
import {
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	utimesSync,
	writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { isPlayFile } from '../../src/content/file.ts';
import { dayKey } from '../../src/core/day.ts';
import { decode } from '../../tools/content/daily.ts';
import { testDay } from '../../tools/content/testday.ts';
import {
	answerFor,
	contentMode,
	contentPlugin,
	createAnswerer,
	dayFiles,
	daysFiles,
	stampOf,
	windowOf,
} from '../../tools/content/vite.ts';
import { readyFiles } from '../content/sample.ts';
import { sourceFiles } from './files.ts';

test('the content a build serves follows one switch', () => {
	assert.equal(contentMode({}, false), 'test');
	assert.equal(contentMode({}, true), 'real');
	assert.equal(contentMode({ RAREBIT_CONTENT: 'test' }, true), 'test');
	assert.equal(contentMode({ RAREBIT_CONTENT: 'real' }, true), 'real');
	assert.throws(
		() => contentMode({ RAREBIT_CONTENT: 'real' }, false),
		/days\.json/,
	);
	assert.throws(
		() => contentMode({ RAREBIT_CONTENT: 'live' }, true),
		/test or real/,
	);
});

test('a build publishes yesterday to three days ahead', () => {
	assert.deepEqual(windowOf('2026-12-18', 3), [
		'2026-12-17',
		'2026-12-18',
		'2026-12-19',
		'2026-12-20',
		'2026-12-21',
	]);
	assert.deepEqual(windowOf('2026-12-31', 1), [
		'2026-12-30',
		'2026-12-31',
		'2027-01-01',
	]);
});

test("a day's four files, in test mode, are the test rounds", () => {
	const files = dayFiles('test', 'content', '2026-12-18');
	assert.deepEqual(Object.keys(files).sort(), [
		'd/2026-12-18/hard.play.bin',
		'd/2026-12-18/hard.reveal.bin',
		'd/2026-12-18/standard.play.bin',
		'd/2026-12-18/standard.reveal.bin',
		't/2026-12-18/hard.play.bin',
		't/2026-12-18/hard.reveal.bin',
		't/2026-12-18/standard.play.bin',
		't/2026-12-18/standard.reveal.bin',
	]);
	for (const name of Object.keys(files))
		if (name.startsWith('d/'))
			assert.deepEqual(files[name], files[`t/${name.slice(2)}`], name);
});

test("a day's files, in real mode, are under d/ only", () => {
	const files = dayFiles('real', 'content', '2026-12-20', {
		load: () => ({ tree: {} as never, problems: [] }),
		build: () => ({ play: new Uint8Array([1]), reveal: new Uint8Array([2]) }),
	});
	assert.deepEqual(Object.keys(files).sort(), [
		'd/2026-12-20/hard.play.bin',
		'd/2026-12-20/hard.reveal.bin',
		'd/2026-12-20/standard.play.bin',
		'd/2026-12-20/standard.reveal.bin',
	]);
});

test('a build of five days loads and checks the tree once', () => {
	let loads = 0;
	const days = [
		'2026-12-18',
		'2026-12-19',
		'2026-12-20',
		'2026-12-21',
		'2026-12-22',
	];
	const files = daysFiles('real', 'content', days, {
		load: () => {
			loads++;
			return { tree: {} as never, problems: [] };
		},
		build: () => ({ play: new Uint8Array([1]), reveal: new Uint8Array([2]) }),
	});
	assert.equal(loads, 1);
	assert.equal(Object.keys(files).length, 20);
	assert.ok(Object.hasOwn(files, 'd/2026-12-22/hard.reveal.bin'));
	daysFiles('test', 'content', days, {
		load: () => {
			loads++;
			return { tree: {} as never, problems: [] };
		},
		build: () => {
			throw new Error('test mode builds no real day');
		},
	});
	assert.equal(loads, 1);
});

test('the dev server answers /t/ from the test rounds in both modes, for any day', () => {
	const built: string[] = [];
	const answer = createAnswerer({
		load: () => ({ tree: {} as never, problems: [] }),
		stamp: () => 'a',
		build: (_tree, day, round) => {
			built.push(`${day}/${round}`);
			return { play: new Uint8Array([1]), reveal: new Uint8Array([2]) };
		},
	});
	for (const mode of ['test', 'real'] as const) {
		const got = answer('/t/2031-01-01/hard.reveal.bin?x=1', mode, 'content');
		assert.ok(got && 'body' in got, mode);
		assert.deepEqual(got.body, testDay('2031-01-01', 'hard').reveal, mode);
		assert.equal(
			answer('/t/2026-02-30/hard.play.bin', mode, 'content')?.status,
			404,
		);
		assert.equal(answer('/t/other.txt', mode, 'content')?.status, 404);
		assert.equal(answer('/t/x', mode, 'content', 'POST'), null);
	}
	assert.deepEqual(built, []);
	for (const bad of [
		'/t/2026-12-18/standard.other.bin',
		'/t/../d/x.bin',
		'/t/2026-12-18/../hard.play.bin',
	])
		for (const mode of ['test', 'real'] as const)
			assert.deepEqual(
				answer(bad, mode, 'content'),
				answer(bad.replace('/t/', '/d/'), mode, 'content'),
				bad,
			);
	const real = answer('/d/2026-12-18/hard.play.bin', 'real', 'content');
	assert.ok(real && 'body' in real);
	assert.deepEqual(real.body, new Uint8Array([1]));
});

test('real mode refuses a tree with problems, naming them', () => {
	assert.throws(
		() => dayFiles('real', 'tests/content/no-such-folder', '2026-12-18'),
		/days/,
	);
});

test('the dev server answers any day, and only addresses that fit', () => {
	const good = answerFor('/d/2026-12-18/standard.play.bin', 'test', 'content');
	assert.ok(good && 'body' in good);
	assert.equal(good.status, 200);
	const file = decode(good.body, '2026-12-18', 'standard', 'play');
	assert.ok(isPlayFile(file, '2026-12-18', 'standard'));
	const far = answerFor('/d/2031-01-01/hard.reveal.bin?x=1', 'test', 'content');
	assert.equal(far?.status, 200);
	assert.equal(dayKey(0), '1970-01-01');
	for (const bad of [
		'/d/2026-02-30/standard.play.bin',
		'/d/2026-12-18/easy.play.bin',
		'/d/2026-12-18/standard.other.bin',
	])
		assert.deepEqual(answerFor(bad, 'test', 'content'), { status: 404 }, bad);
	assert.equal(answerFor('/standard/', 'test', 'content'), null);
});

test('nothing under src imports from tests or tools, and the game takes its content from daily files', () => {
	for (const file of sourceFiles('src'))
		assert.doesNotMatch(
			readFileSync(file, 'utf8'),
			/from '[^']*\/(tests|tools)\//,
			file,
		);
	const game = readFileSync('src/ui/game/useGame.ts', 'utf8');
	assert.match(game, /gameContent\(browserDaily\(\)\)/);
	assert.doesNotMatch(game, /fixture/);
});

test('the build knows the plugin and the pictures are taken on the test rounds', () => {
	assert.match(readFileSync('vite.config.ts', 'utf8'), /contentPlugin\(\)/);
	const shots = readFileSync('tools/shots.ts', 'utf8');
	assert.match(shots, /content: 'test' \| 'real' = 'test'/);
	assert.match(shots, /RAREBIT_CONTENT: content/);
	assert.match(shots, /prepare\(args\[1\] === 'real' \? 'real' : 'test'\)/);
});

test('only a GET or a HEAD under /d/ is ours', () => {
	assert.equal(
		answerFor('/d/2026-12-18/standard.play.bin', 'test', 'content', 'POST'),
		null,
	);
	assert.equal(
		answerFor('/d/2026-12-18/standard.play.bin', 'test', 'content', 'HEAD')
			?.status,
		200,
	);
});

function counting() {
	const calls = { load: 0, stamp: 'a', built: [] as string[] };
	const answer = createAnswerer({
		load: () => {
			calls.load++;
			return { tree: {} as never, problems: [] };
		},
		stamp: () => calls.stamp,
		build: (_tree, day, round) => {
			calls.built.push(`${day}/${round}`);
			return { play: new Uint8Array([1]), reveal: new Uint8Array([2]) };
		},
	});
	return { calls, answer };
}

test('the dev server builds only the round a request asks for', () => {
	const { calls, answer } = counting();
	const got = answer(
		'/d/2026-12-18/standard.reveal.bin',
		'real',
		'content',
		'GET',
	);
	assert.deepEqual(got, { status: 200, body: new Uint8Array([2]) });
	assert.deepEqual(calls.built, ['2026-12-18/standard']);
});

test('the dev server checks the tree once until a file under content changes', () => {
	const { calls, answer } = counting();
	answer('/d/2026-12-18/standard.play.bin', 'real', 'content', 'GET');
	answer('/d/2026-12-18/hard.play.bin', 'real', 'content', 'GET');
	assert.equal(calls.load, 1);
	calls.stamp = 'b';
	answer('/d/2026-12-18/hard.play.bin', 'real', 'content', 'GET');
	assert.equal(calls.load, 2);
});

test('the stamp of a folder moves when a file in it is written again', () => {
	const dir = mkdtempSync(join(tmpdir(), 'rarebit-stamp-'));
	try {
		writeFileSync(join(dir, 'days.json'), '{}');
		const before = stampOf(dir);
		assert.equal(stampOf(dir), before);
		utimesSync(join(dir, 'days.json'), new Date(), new Date(Date.now() + 5000));
		assert.notEqual(stampOf(dir), before);
		assert.equal(stampOf(join(dir, 'missing')), '');
	} finally {
		rmSync(dir, { recursive: true });
	}
});

test('RAREBIT_DAYS must be a whole number from 0 to 60', () => {
	const plugin = contentPlugin();
	const run = (days: string) => {
		const saved = process.env.RAREBIT_DAYS;
		process.env.RAREBIT_DAYS = days;
		try {
			const hook = plugin.generateBundle;
			const fn = typeof hook === 'function' ? hook : hook?.handler;
			fn?.call(
				{ info() {}, emitFile() {} } as never,
				{} as never,
				{} as never,
				false,
			);
		} finally {
			if (saved === undefined) delete process.env.RAREBIT_DAYS;
			else process.env.RAREBIT_DAYS = saved;
		}
	};
	for (const bad of ['-1', '61', '2.5', 'soon'])
		assert.throws(() => run(bad), /whole number from 0 to 60/, bad);
	run('0');
	run('60');
});

test('real mode reports every problem, one to a line', () => {
	const dir = mkdtempSync(join(tmpdir(), 'rarebit-tree-'));
	try {
		const files = {
			...readyFiles(),
			'days.json': JSON.stringify({
				batches: [
					{
						from: '2026-12-20',
						days: [
							{
								id: 'one',
								standard: ['no-such-one', 'no-such-two'],
								hard: Array(6).fill('h-sorting-algorithm'),
							},
						],
					},
				],
			}),
		};
		for (const [name, text] of Object.entries(files)) {
			mkdirSync(dirname(join(dir, name)), { recursive: true });
			writeFileSync(join(dir, name), text);
		}
		let message = '';
		try {
			dayFiles('real', dir, '2026-12-20');
		} catch (error) {
			message = error instanceof Error ? error.message : String(error);
		}
		const lines = message.split('\n');
		assert.ok(lines.length >= 2, message);
		assert.ok(
			lines.every((l) => l.startsWith('days.json')),
			message,
		);
	} finally {
		rmSync(dir, { recursive: true });
	}
});

test('the cards page exists for the dev server and is in no build', () => {
	assert.match(readFileSync('cards.html', 'utf8'), /id="cards-root"/);
	assert.doesNotMatch(readFileSync('vite.config.ts', 'utf8'), /cards/);
	assert.match(readFileSync('tools/content/vite.ts', 'utf8'), /\/_cards\.json/);
	assert.match(readFileSync('tools/smoke.ts', 'utf8'), /cards\.html/);
});
