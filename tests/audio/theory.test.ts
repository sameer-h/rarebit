import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	bassNote,
	ladder,
	midiToHz,
	noteToMidi,
	parseChord,
	voicing,
} from '../../src/audio/theory.ts';

test('notes', () => {
	assert.deepEqual(
		['A4', 'C4', 'F#5', 'Bb3'].map(noteToMidi),
		[69, 60, 78, 58],
	);
	assert.equal(midiToHz(69), 440);
	assert.ok(Math.abs(midiToHz(81) - 880) < 1e-9);
});
test('chords', () => {
	assert.deepEqual(parseChord('Dmaj9'), {
		root: 2,
		kind: 'maj9',
		symbol: 'Dmaj9',
	});
	assert.deepEqual(
		[parseChord('F#m7').root, parseChord('F#m7').kind],
		[6, 'm7'],
	);
	assert.deepEqual(
		[parseChord('B7b9').root, parseChord('B7b9').kind],
		[11, '7b9'],
	);
	assert.deepEqual(
		[parseChord('Bb13').root, parseChord('Bb13').kind],
		[10, '13'],
	);
	assert.deepEqual([parseChord('D69').root, parseChord('D69').kind], [2, '69']);
	assert.throws(() => parseChord('Dsus4'), /Dsus4/);
});
test('ladders, voicings and bass register', () => {
	assert.deepEqual(ladder(parseChord('Dmaj9')), [9, 11, 1, 4, 6]);
	assert.deepEqual(ladder(parseChord('B7b9')), [11, 3, 6, 9]);
	assert.deepEqual(voicing(parseChord('Dmaj9')), [57, 61, 64, 66]);
	assert.deepEqual([2, 9, 11].map(bassNote), [50, 45, 47]);
});
