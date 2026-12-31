import type { Round, Stage } from '../../src/core/types.ts';
export type Slot = string;
export interface Palette {
	slots: Map<Slot, string>;
	allowed: Record<Round, Record<0 | 1 | 2, Slot[]>>;
	overrides: { stage: Stage; round: Round; from: Slot; to: Slot }[];
}

const COLOUR = /^#[0-9a-f]{6}$/i;
const ROUNDS: Round[] = ['standard', 'hard'];

export function parsePalette(text: string, file = 'palette'): Palette {
	const slots = new Map<Slot, string>();
	const allowed: Palette['allowed'] = {
		standard: { 0: [], 1: [], 2: [] },
		hard: { 0: [], 1: [], 2: [] },
	};
	const overrides: Palette['overrides'] = [];

	text.split(/\r?\n/).forEach((raw, i) => {
		const fail = (msg: string): never => {
			throw new Error(`${file}:${i + 1}: ${msg}`);
		};
		const tokens: string[] = [];
		for (const t of raw.trim().split(/\s+/)) {
			if (t === '') continue;
			// A lone '#' (or a '#' token that is not a colour at line start) starts a comment.
			if (t === '#' || (tokens.length === 0 && t.startsWith('#'))) break;
			tokens.push(t);
		}
		const [kind, ...args] = tokens;
		if (kind === undefined) return;

		const slotOrFail = (s: string): Slot =>
			slots.has(s) ? s : fail(`unknown slot ${s}`);
		const stageArg = (s: string | undefined): 0 | 1 | 2 => {
			if (s === '0' || s === '1' || s === '2') return Number(s) as 0 | 1 | 2;
			return fail(`bad stage ${s ?? '(missing)'}`);
		};
		const roundsArg = (s: string | undefined): Round[] => {
			if (s === 'all') return ROUNDS;
			if (s === 'standard' || s === 'hard') return [s];
			return fail(`bad round ${s ?? '(missing)'}`);
		};

		if (kind === 'ramp') {
			const [letter, first, ...colours] = args;
			if (letter === undefined || !/^[a-z]$/.test(letter))
				fail(`bad ramp letter ${letter}`);
			if (first === undefined || !/^\d+$/.test(first))
				fail(`bad first index ${first}`);
			if (colours.length === 0) fail('ramp has no colours');
			colours.forEach((c, n) => {
				if (!COLOUR.test(c)) fail(`bad colour ${c}`);
				const slot = `${letter}${Number(first) + n}`;
				if (slots.has(slot)) fail(`duplicate slot ${slot}`);
				slots.set(slot, c.toLowerCase());
			});
		} else if (kind === 'stage') {
			const [n, r, ...list] = args;
			const stage = stageArg(n);
			const rounds = roundsArg(r);
			if (list.length === 0) fail('stage lists no slots');
			for (const s of list) slotOrFail(s);
			for (const round of rounds) allowed[round][stage] = [...list];
		} else if (kind === 'map') {
			const [n, r, from, arrow, to, ...extra] = args;
			const stage = stageArg(n);
			const rounds = roundsArg(r);
			if (
				arrow !== '->' ||
				to === undefined ||
				extra.length > 0 ||
				from === undefined
			)
				fail('expected: map <stage> <round> <slot> -> <slot>');
			const f = slotOrFail(from as string);
			const t = slotOrFail(to as string);
			for (const round of rounds)
				overrides.push({ stage, round, from: f, to: t });
		} else {
			fail(`unknown line kind ${kind}`);
		}
	});

	return { slots, allowed, overrides };
}
