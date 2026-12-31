import type { Chord } from './theory.ts';
import { bassNote, noteToMidi, parseChord, voicing } from './theory.ts';

export type Voice = 'lead' | 'arp' | 'bass' | 'shaker' | 'rim' | 'kick';
export interface Tune {
	bpm: number;
	swing: number;
	key: string;
	form: string[];
	transpose?: number;
	chords: Record<string, string>;
	patterns: {
		bass: string;
		arp: [string, string];
		shaker: string;
		rim: [string, string];
		kick: string;
	};
	lead?: Record<string, string>;
}
export interface NoteEvent {
	voice: Voice;
	tick: number;
	durTicks: number;
	midi?: number;
	accent?: boolean;
}
export interface Expanded {
	events: NoteEvent[];
	chordAtStep: Chord[];
	totalSteps: number;
}

export const TICKS_PER_STEP = 12;
const STEPS_PER_BAR = 16;
const ROOT_NAMES = [
	'C',
	'C#',
	'D',
	'Eb',
	'E',
	'F',
	'F#',
	'G',
	'G#',
	'A',
	'Bb',
	'B',
];

/** Chord symbols of one bar: one, or two that split the bar in half. */
function barSymbols(bar: string): string[] {
	return bar.trim().split(/\s+/).filter(Boolean);
}

function splitBars(text: string): string[] {
	return text.split('|').map((b) => b.trim());
}

function transposeChord(c: Chord, n: number): Chord {
	if (n === 0) return c;
	const root = (((c.root + n) % 12) + 12) % 12;
	return { root, kind: c.kind, symbol: `${ROOT_NAMES[root]}${c.kind}` };
}

interface Bar {
	section: string;
	/** Bar number within its section, from 0. */
	index: number;
	chords: Chord[];
}

function formBars(t: Tune): Bar[] {
	const shift = t.transpose ?? 0;
	return t.form.flatMap((section) => {
		const text = t.chords[section];
		if (text === undefined) throw new Error(`form: no section ${section}`);
		return splitBars(text).map((bar, index) => ({
			section,
			index,
			chords: barSymbols(bar).map((s) => transposeChord(parseChord(s), shift)),
		}));
	});
}

function chordsOfBar(bar: Bar): Chord[] {
	const [first, second] = bar.chords;
	if (!first)
		throw new Error(`chords ${bar.section} bar ${bar.index + 1}: empty bar`);
	return Array.from({ length: STEPS_PER_BAR }, (_, s) =>
		s < 8 || !second ? first : second,
	);
}

interface Hit {
	/** Step within the bar. */
	step: number;
	len: number;
	ch: string;
}

/** Notes of one pattern: a character starts a note, following '-' extend it, '.' rests. */
function hits(pattern: string, isStart: (ch: string) => boolean): Hit[] {
	const out: Hit[] = [];
	let current: Hit | undefined;
	[...pattern].forEach((ch, step) => {
		if (isStart(ch)) {
			current = { step, len: 1, ch };
			out.push(current);
		} else if (ch === '-' && current) {
			current.len += 1;
		} else {
			current = undefined;
		}
	});
	return out;
}

function event(
	voice: Voice,
	step: number,
	len: number,
	extra: Partial<NoteEvent>,
): NoteEvent {
	return {
		voice,
		tick: step * TICKS_PER_STEP,
		durTicks: len * TICKS_PER_STEP,
		...extra,
	};
}

function bassEvents(
	t: Tune,
	chordAtStep: Chord[],
	totalSteps: number,
): NoteEvent[] {
	return Array.from(
		{ length: totalSteps / STEPS_PER_BAR },
		(_, bar) => bar,
	).flatMap((bar) =>
		hits(t.patterns.bass, (ch) => ch === '1' || ch === '5' || ch === 'N').map(
			(h) => {
				const at = bar * STEPS_PER_BAR + h.step;
				const chord = chordAtStep[at];
				const next =
					chordAtStep[(bar * STEPS_PER_BAR + STEPS_PER_BAR) % totalSteps];
				const pc =
					h.ch === 'N'
						? next?.root
						: h.ch === '5' && chord
							? (chord.root + 7) % 12
							: chord?.root;
				return event('bass', at, h.len, { midi: bassNote(pc ?? 0) });
			},
		),
	);
}

function arpEvents(
	t: Tune,
	chordAtStep: Chord[],
	totalSteps: number,
): NoteEvent[] {
	const out: NoteEvent[] = [];
	for (let bar = 0; bar < totalSteps / STEPS_PER_BAR; bar++) {
		const pattern = t.patterns.arp[bar % 2] ?? '';
		for (const h of hits(pattern, (ch) => ch >= 'a' && ch <= 'd')) {
			const at = bar * STEPS_PER_BAR + h.step;
			const chord = chordAtStep[at];
			if (!chord) continue;
			out.push(
				event('arp', at, h.len, {
					midi: voicing(chord)[h.ch.charCodeAt(0) - 97],
				}),
			);
		}
	}
	return out;
}

function percussion(
	voice: Voice,
	patternFor: (bar: number) => string,
	accentOf: (ch: string) => boolean,
	hitChars: string,
	bars: number,
): NoteEvent[] {
	const out: NoteEvent[] = [];
	for (let bar = 0; bar < bars; bar++) {
		[...patternFor(bar)].forEach((ch, step) => {
			if (hitChars.includes(ch)) {
				out.push(
					event(voice, bar * STEPS_PER_BAR + step, 1, { accent: accentOf(ch) }),
				);
			}
		});
	}
	return out;
}

type LeadToken =
	| { ok: true; midi: number | undefined; steps: number }
	| { ok: false; problem: string };

/** Parses 'F#5:2' or 'r:4' into a MIDI number (undefined for a rest) and a length. */
function leadToken(token: string): LeadToken {
	const [name = '', steps] = token.split(':');
	if (steps === undefined || !/^\d+$/.test(steps) || Number(steps) < 1) {
		return { ok: false, problem: `token "${token}" has no valid duration` };
	}
	if (name === 'r') return { ok: true, midi: undefined, steps: Number(steps) };
	try {
		return { ok: true, midi: noteToMidi(name), steps: Number(steps) };
	} catch {
		return { ok: false, problem: `unknown note ${name}` };
	}
}

function leadEvents(t: Tune, bars: Bar[]): NoteEvent[] {
	const shift = t.transpose ?? 0;
	const out: NoteEvent[] = [];
	bars.forEach((bar, i) => {
		const text = t.lead?.[bar.section];
		const barText = text === undefined ? undefined : splitBars(text)[bar.index];
		if (!barText) return;
		let step = i * STEPS_PER_BAR;
		for (const token of barText.split(/\s+/).filter(Boolean)) {
			const parsed = leadToken(token);
			if (!parsed.ok) continue;
			if (parsed.midi !== undefined)
				out.push(
					event('lead', step, parsed.steps, { midi: parsed.midi + shift }),
				);
			step += parsed.steps;
		}
	});
	return out;
}

export function expandTune(t: Tune): Expanded {
	const problems = lintTune(t);
	if (problems.length > 0) throw new Error(problems.join('; '));
	const bars = formBars(t);
	const chordAtStep = bars.flatMap(chordsOfBar);
	const totalSteps = bars.length * STEPS_PER_BAR;
	const { patterns } = t;
	const events = [
		...leadEvents(t, bars),
		...arpEvents(t, chordAtStep, totalSteps),
		...bassEvents(t, chordAtStep, totalSteps),
		...percussion(
			'shaker',
			() => patterns.shaker,
			(c) => c === 'X',
			'xX',
			bars.length,
		),
		...percussion(
			'rim',
			(b) => patterns.rim[b % 2] ?? '',
			() => false,
			'x',
			bars.length,
		),
		...percussion(
			'kick',
			() => patterns.kick,
			(c) => c === 'x',
			'xo',
			bars.length,
		),
	];
	return { events, chordAtStep, totalSteps };
}

export function transposeTune(t: Tune, semitones: number): Tune {
	return { ...t, transpose: (t.transpose ?? 0) + semitones };
}

export function soundingAt(
	e: Expanded,
	step: number,
	voices: Voice[],
): number[] {
	const from = step * TICKS_PER_STEP;
	const to = from + TICKS_PER_STEP;
	return e.events
		.filter((ev) => ev.midi !== undefined && voices.includes(ev.voice))
		.filter((ev) => ev.tick < to && ev.tick + ev.durTicks > from)
		.map((ev) => ev.midi ?? 0);
}

const CHORD_TONES: Record<Chord['kind'], number[]> = {
	maj7: [0, 4, 7, 11],
	maj9: [0, 4, 7, 11, 2],
	'69': [0, 4, 7, 9, 2],
	'13': [0, 4, 7, 10, 2, 9],
	m7: [0, 3, 7, 10],
	m9: [0, 3, 7, 10, 2],
	'7b9': [0, 4, 7, 10, 1],
};

const ALPHABETS = {
	bass: '15N-.',
	arp: 'abcd-.',
	shaker: 'xX.',
	rim: 'x.',
	kick: 'xo.',
};

function lintPattern(
	name: string,
	pattern: unknown,
	alphabet: string,
): string[] {
	const p = typeof pattern === 'string' ? pattern : '';
	const out: string[] = [];
	if (p.length !== STEPS_PER_BAR)
		out.push(`pattern ${name}: ${p.length} steps, expected ${STEPS_PER_BAR}`);
	[...p].forEach((ch, step) => {
		if (!alphabet.includes(ch)) {
			out.push(
				`pattern ${name}: unknown character "${ch}" at step ${step + 1}`,
			);
		} else if (ch === '-' && (step === 0 || p[step - 1] === '.')) {
			out.push(`pattern ${name}: "-" at step ${step + 1} has nothing to hold`);
		}
	});
	return out;
}

function lintPatterns(t: Tune): string[] {
	const { bass, arp, shaker, rim, kick } = t.patterns;
	return [
		...lintPattern('bass', bass, ALPHABETS.bass),
		...lintPattern('arp[0]', arp?.[0], ALPHABETS.arp),
		...lintPattern('arp[1]', arp?.[1], ALPHABETS.arp),
		...lintPattern('shaker', shaker, ALPHABETS.shaker),
		...lintPattern('rim[0]', rim?.[0], ALPHABETS.rim),
		...lintPattern('rim[1]', rim?.[1], ALPHABETS.rim),
		...lintPattern('kick', kick, ALPHABETS.kick),
	];
}

function lintLeadBar(
	label: string,
	text: string,
	chords: Chord[] | undefined,
): string[] {
	const out: string[] = [];
	let step = 0;
	let notes = 0;
	for (const token of text.split(/\s+/).filter(Boolean)) {
		const parsed = leadToken(token);
		if (!parsed.ok) {
			out.push(`${label}: ${parsed.problem}`);
			continue;
		}
		const { midi, steps } = parsed;
		if (midi !== undefined) {
			notes += 1;
			const name = token.split(':')[0];
			if (midi < 69 || midi > 81)
				out.push(`${label}: ${name} is outside the lead range A4 to A5`);
			const chord = chords && (step < 8 || !chords[1] ? chords[0] : chords[1]);
			if (
				steps >= 4 &&
				chord &&
				!CHORD_TONES[chord.kind].some(
					(o) => (chord.root + o) % 12 === midi % 12,
				)
			) {
				out.push(
					`${label}: ${name} lasts ${steps} steps and is not a chord tone of ${chord.symbol}`,
				);
			}
		}
		step += steps;
	}
	if (step !== STEPS_PER_BAR)
		out.push(`${label}: ${step} steps, expected ${STEPS_PER_BAR}`);
	if (notes > 5) out.push(`${label}: ${notes} notes, at most 5`);
	return out;
}

function isChord(symbol: string): boolean {
	try {
		parseChord(symbol);
		return true;
	} catch {
		return false;
	}
}

/** Lints one chord section; returns its parsed bars (undefined where a chord is unknown). */
function lintChordSection(
	section: string,
	text: string,
	out: string[],
): (Chord[] | undefined)[] {
	return splitBars(text).map((bar, i) => {
		const label = `chords ${section} bar ${i + 1}`;
		const symbols = barSymbols(bar);
		if (symbols.length === 0) out.push(`${label}: empty bar`);
		if (symbols.length > 2)
			out.push(`${label}: ${symbols.length} chords, at most 2`);
		const bad = symbols.filter((s) => !isChord(s));
		for (const s of bad) out.push(`${label}: unknown chord ${s}`);
		return bad.length > 0 ? undefined : symbols.map(parseChord);
	});
}

/** Checks the tune as written, before transposition. Never throws. */
export function lintTune(t: Tune): string[] {
	const out = lintPatterns(t);
	const parsed: Record<string, (Chord[] | undefined)[]> = {};
	for (const [section, text] of Object.entries(t.chords ?? {})) {
		parsed[section] = lintChordSection(section, String(text), out);
	}
	for (const section of t.form ?? []) {
		if (t.chords?.[section] === undefined)
			out.push(`form: no section ${section}`);
	}
	for (const [section, text] of Object.entries(t.lead ?? {})) {
		const bars = splitBars(String(text));
		const chordBars = parsed[section];
		if (chordBars === undefined) {
			out.push(`lead ${section}: no chords section ${section}`);
		} else if (chordBars.length !== bars.length) {
			out.push(
				`lead ${section}: ${bars.length} bars, chords ${section} has ${chordBars.length}`,
			);
		}
		bars.forEach((bar, i) => {
			out.push(
				...lintLeadBar(`lead ${section} bar ${i + 1}`, bar, chordBars?.[i]),
			);
		});
	}
	return out;
}
