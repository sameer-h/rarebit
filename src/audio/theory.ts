const LETTERS: Record<string, number> = {
	C: 0,
	D: 2,
	E: 4,
	F: 5,
	G: 7,
	A: 9,
	B: 11,
};

/** 'A4' -> 69. Accepts '#' and 'b'. */
export function noteToMidi(name: string): number {
	const m = /^([A-G])([#b]?)(-?\d+)$/.exec(name);
	if (!m) throw new Error(`unknown note: ${name}`);
	const [, letter = '', acc = '', oct = ''] = m;
	const shift = acc === '#' ? 1 : acc === 'b' ? -1 : 0;
	return (Number(oct) + 1) * 12 + (LETTERS[letter] ?? 0) + shift;
}

export function midiToHz(midi: number): number {
	return 440 * 2 ** ((midi - 69) / 12);
}

export type ChordKind = 'maj7' | 'maj9' | '69' | '13' | 'm7' | 'm9' | '7b9';
export interface Chord {
	root: number;
	kind: ChordKind;
	symbol: string;
}

interface KindTable {
	ladder: number[];
	stable: number[];
	voicing: [number, number, number, number];
}

const KINDS: Record<ChordKind, KindTable> = {
	maj7: { ladder: [7, 9, 11, 2, 4], stable: [4, 7], voicing: [4, 7, 11, 2] },
	maj9: { ladder: [7, 9, 11, 2, 4], stable: [4, 7], voicing: [4, 7, 11, 2] },
	'69': { ladder: [0, 2, 4, 7, 9], stable: [0, 4, 7], voicing: [4, 7, 9, 2] },
	'13': { ladder: [0, 2, 4, 7, 9], stable: [0, 4, 7], voicing: [4, 9, 10, 2] },
	m7: { ladder: [0, 3, 5, 7, 10], stable: [0, 3, 7], voicing: [3, 7, 10, 5] },
	m9: { ladder: [0, 2, 5, 7, 10], stable: [0, 7], voicing: [3, 7, 10, 2] },
	'7b9': { ladder: [0, 4, 7, 10], stable: [0, 4, 7], voicing: [4, 7, 10, 1] },
};

/** Longest suffix first, so '69' is never read as '6' plus something. */
const KIND_NAMES = (Object.keys(KINDS) as ChordKind[]).sort(
	(a, b) => b.length - a.length,
);

export function parseChord(symbol: string): Chord {
	const m = /^([A-G])([#b]?)(.*)$/.exec(symbol);
	const kind = KIND_NAMES.find((k) => k === m?.[3]);
	if (!m || !kind) throw new Error(`unknown chord: ${symbol}`);
	const shift = m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0;
	const root = ((((LETTERS[m[1] ?? ''] ?? 0) + shift) % 12) + 12) % 12;
	return { root, kind, symbol };
}

function pitchClasses(c: Chord, offsets: number[]): number[] {
	return offsets.map((o) => (c.root + o) % 12);
}

export function ladder(c: Chord): number[] {
	return pitchClasses(c, KINDS[c.kind].ladder);
}

export function stableTones(c: Chord): number[] {
	return pitchClasses(c, KINDS[c.kind].stable);
}

/** The one MIDI value in [low, low + 11] with this pitch class. */
function placeIn(pc: number, low: number): number {
	return low + ((((pc - low) % 12) + 12) % 12);
}

export function voicing(c: Chord): [number, number, number, number] {
	const v = pitchClasses(c, KINDS[c.kind].voicing)
		.map((pc) => placeIn(pc, 55))
		.sort((a, b) => a - b);
	return [v[0] ?? 0, v[1] ?? 0, v[2] ?? 0, v[3] ?? 0];
}

export function bassNote(pitchClass: number): number {
	return placeIn(pitchClass, 40);
}
