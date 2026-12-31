import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	MUSIC_OFF_STEP_MS,
	type RewardRun,
	RING_MS,
	rewardRun,
	rewardRunMusicOff,
} from '../../src/audio/reward.ts';
import {
	expandTune,
	soundingAt,
	TICKS_PER_STEP,
	transposeTune,
} from '../../src/audio/score.ts';
import { groove } from '../../themes/rarebit/tunes/groove.tune.ts';

const g = expandTune(groove);
const midis = (r: RewardRun) => r.notes.map((x) => x.midi);

test('worked examples', () => {
	assert.deepEqual(midis(rewardRun(g, 0, 3)), [69, 71, 73]);
	assert.deepEqual(midis(rewardRun(g, 0, 8)), [69, 71, 73, 76, 78, 81, 83, 85]);
	assert.deepEqual(midis(rewardRun(g, 12, 4)), [69, 71, 75, 78]); // crosses into B7b9
	assert.deepEqual(
		rewardRun(g, 62, 3).notes.map((x) => x.step),
		[62, 63, 0],
	); // wraps
	assert.equal(rewardRun(g, 0, 1).doubleMidi, 66);
	assert.equal(rewardRun(g, 0, 3).doubleMidi, 69);
});

test('a shorter run is the start of a longer one', () => {
	for (let s = 0; s < g.totalSteps; s++) {
		const full = midis(rewardRun(g, s, 8));
		for (let n = 1; n < 8; n++)
			assert.deepEqual(midis(rewardRun(g, s, n)), full.slice(0, n));
	}
});

test('no note sits a semitone above the accompaniment, in any key, from any step', () => {
	let top = 0;
	let runs = 0;
	let pairs = 0;
	for (let key = 0; key < 12; key++) {
		const e = expandTune(transposeTune(groove, key));
		for (let s = 0; s < e.totalSteps; s++)
			for (let n = 1; n <= 8; n++) {
				runs += 1;
				for (const note of rewardRun(e, s, n).notes) {
					top = Math.max(top, note.midi);
					for (const other of soundingAt(e, note.step, ['bass', 'arp'])) {
						pairs += 1;
						assert.notEqual(
							(((note.midi - other) % 12) + 12) % 12,
							1,
							`key ${key} start ${s} n ${n} step ${note.step}`,
						);
					}
				}
			}
	}
	assert.equal(runs, 6144);
	assert.equal(pairs, 41472);
	assert.ok(top <= 91); // G6
});

test('a run on every second or third step lands where it should and still clashes with nothing', () => {
	const e = expandTune(groove);
	for (const every of [2, 3] as const)
		for (let start = 0; start < e.totalSteps; start++)
			for (let n = 1; n <= 8; n++) {
				const run = rewardRun(e, start, n, every);
				assert.deepEqual(
					run.notes.map((note) => note.step),
					Array.from(
						{ length: n },
						(_, i) => (start + i * every) % e.totalSteps,
					),
				);
				for (const note of run.notes)
					for (const other of soundingAt(e, note.step, ['bass', 'arp']))
						assert.notEqual(
							(((note.midi - other) % 12) + 12) % 12,
							1,
							`every ${every}, start ${start}, n ${n}`,
						);
			}
});

test('music off uses a fixed ladder', () => {
	assert.deepEqual(
		rewardRunMusicOff(5).notes.map((x) => x.midi),
		[69, 71, 74, 76, 78],
	); // D6/9 from A4
	assert.equal(rewardRunMusicOff(5).ring, 'full');
	assert.equal(RING_MS, 450);
	assert.equal(MUSIC_OFF_STEP_MS, 130);
});

test('ring is cut when a clash is due', () => {
	const quiet = { ...g, events: [] };
	assert.equal(rewardRun(quiet, 0, 3).ring, 'full');
	const clash = {
		...g,
		events: [
			{
				voice: 'arp' as const,
				tick: 3 * TICKS_PER_STEP,
				durTicks: TICKS_PER_STEP,
				midi: 60,
			},
		],
	};
	assert.equal(rewardRun(clash, 0, 3).ring, 'cut'); // 73 over 60 is a minor ninth
});

test('out-of-range arguments throw RangeError', () => {
	for (const n of [0, 9, 1.5, Number.NaN])
		assert.throws(() => rewardRun(g, 0, n), RangeError);
	for (const s of [-1, g.totalSteps, 0.5])
		assert.throws(() => rewardRun(g, s, 3), RangeError);
	for (const n of [0, 9, 2.5])
		assert.throws(() => rewardRunMusicOff(n), RangeError);
});
