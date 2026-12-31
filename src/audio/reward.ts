import type { Expanded } from './score.ts';
import { soundingAt } from './score.ts';
import type { Chord } from './theory.ts';
import { ladder, parseChord, stableTones } from './theory.ts';

export interface RewardNote {
	step: number;
	midi: number;
}
export interface RewardRun {
	notes: RewardNote[];
	doubleMidi: number;
	ring: 'full' | 'cut';
}

export const RING_MS = 450;
export const MUSIC_OFF_STEP_MS = 130;

const FIRST_NOTE_FLOOR = 67;
const MAX_NOTES = 8;
/** The chord a reward note is judged against sits two steps ahead of its own step. */
const CHORD_LOOKAHEAD_STEPS = 2;
const RING_STEPS = 3;

const mod12 = (n: number) => ((n % 12) + 12) % 12;

/** Smallest MIDI number at or above `floor` whose pitch class is in `pitchClasses`. */
function lowestAtOrAbove(pitchClasses: number[], floor: number): number {
	let midi = floor;
	while (!pitchClasses.includes(mod12(midi))) midi += 1;
	return midi;
}

/** Largest MIDI number at or below `ceiling` whose pitch class is in `pitchClasses`. */
function highestAtOrBelow(pitchClasses: number[], ceiling: number): number {
	let midi = ceiling;
	while (!pitchClasses.includes(mod12(midi))) midi -= 1;
	return midi;
}

/**
 * The note-choosing rule. Note 1 is the lowest ladder pitch from MIDI 67 up;
 * each later note is the lowest ladder pitch of its own chord above the last.
 * `doubleMidi` is the highest stable tone at least 3 semitones under the last note.
 */
function chooseNotes(chords: Chord[]): { midis: number[]; doubleMidi: number } {
	const midis: number[] = [];
	let previous = FIRST_NOTE_FLOOR - 1;
	for (const chord of chords) {
		previous = lowestAtOrAbove(ladder(chord), previous + 1);
		midis.push(previous);
	}
	const lastChord = chords[chords.length - 1];
	if (lastChord === undefined) throw new RangeError('no chords');
	return {
		midis,
		doubleMidi: highestAtOrBelow(stableTones(lastChord), previous - 3),
	};
}

function checkRunLength(n: number): void {
	if (!Number.isInteger(n) || n < 1 || n > MAX_NOTES)
		throw new RangeError(`n must be an integer from 1 to ${MAX_NOTES}: ${n}`);
}

export function rewardRun(
	e: Expanded,
	startStep: number,
	n: number,
	every: 1 | 2 | 3 = 1,
): RewardRun {
	checkRunLength(n);
	if (
		!Number.isInteger(startStep) ||
		startStep < 0 ||
		startStep >= e.totalSteps
	)
		throw new RangeError(
			`startStep must be an integer from 0 to ${e.totalSteps - 1}: ${startStep}`,
		);
	const steps = Array.from(
		{ length: n },
		(_, i) => (startStep + i * every) % e.totalSteps,
	);
	const chords = steps.map((step) => {
		const chord = e.chordAtStep[(step + CHORD_LOOKAHEAD_STEPS) % e.totalSteps];
		if (chord === undefined) throw new RangeError(`no chord at step ${step}`);
		return chord;
	});
	const { midis, doubleMidi } = chooseNotes(chords);
	const notes = steps.map((step, i) => ({ step, midi: midis[i] ?? 0 }));
	const lastNote = midis[n - 1] ?? 0;
	const lastStep = steps[n - 1] ?? 0;
	let ring: RewardRun['ring'] = 'full';
	for (let i = 1; i <= RING_STEPS; i++) {
		const later = soundingAt(e, (lastStep + i) % e.totalSteps, ['bass', 'arp']);
		for (const other of later)
			for (const note of [lastNote, doubleMidi])
				if (mod12(note - other) === 1) ring = 'cut';
	}
	return { notes, doubleMidi, ring };
}

export function rewardRunMusicOff(n: number): RewardRun {
	checkRunLength(n);
	const chord = parseChord('D69');
	const { midis, doubleMidi } = chooseNotes(
		Array.from({ length: n }, () => chord),
	);
	return {
		notes: midis.map((midi, step) => ({ step, midi })),
		doubleMidi,
		ring: 'full',
	};
}
