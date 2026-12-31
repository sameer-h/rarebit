import type { Round } from '../../src/core/types.ts';
import type { Palette, Ramp } from '../../src/scene/palette.ts';
import { fromLab, hex, type Lab, mixLab, toLab } from './lab.ts';

export type Stop = readonly [position: number, colour: string];

export interface RampDef {
	name: string;
	n: number;
	stops: readonly Stop[];
}

export interface GlowDef {
	toward: string;
	amount: number;
}

export interface PaletteDef {
	ramps: readonly RampDef[];
	petals: readonly string[];
	cycled: readonly RampDef[];
	levels: readonly string[];
	core: GlowDef;
	halo: GlowDef;
	night: Record<Round, { four: readonly string[]; two: readonly string[] }>;
}

export interface BuiltPalette extends Palette {
	tones: Record<Round, { four: number[]; two: number[] }>;
	lantern: { level: number[]; core: number[]; halo: number[] };
}

const LIMIT = 255;

function must<T>(v: T | undefined, what: string): T {
	if (v === undefined) throw new Error(`missing ${what}`);
	return v;
}

export function buildPalette(
	game: ReadonlyMap<string, string>,
	def: PaletteDef,
): BuiltPalette {
	const rgb: Palette['rgb'] = [];
	const slot: Record<string, number> = {};
	const ramp: Record<string, Ramp> = {};
	const rampOf: (string | null)[] = [];

	const add = (c: [number, number, number], name: string | null): number => {
		rampOf[rgb.length] = name;
		return rgb.push(c) - 1;
	};
	const colourOf = (name: string): string =>
		must(game.get(name), `game colour ${name}`);

	for (const [name, h] of game) slot[name] = add(hex(h), null);

	const addRamp = (r: RampDef) => {
		ramp[r.name] = { a: rgb.length, n: r.n };
		const labs = r.stops.map(([p, h]) => [p, toLab(hex(h))] as const);
		for (let i = 0; i < r.n; i++) {
			const t = r.n === 1 ? 0 : i / (r.n - 1);
			let k = 0;
			while (k < labs.length - 2 && t > must(labs[k + 1], 'stop')[0]) k++;
			const [p0, c0] = must(labs[k], 'stop');
			const [p1, c1] = must(labs[k + 1], 'stop');
			add(
				fromLab(mixLab(c0, c1, Math.max(0, Math.min(1, (t - p0) / (p1 - p0))))),
				r.name,
			);
		}
	};

	for (const r of def.ramps) addRamp(r);
	for (const k of def.petals)
		slot[`petal_${k}`] = add(hex(colourOf(k)), 'petal');
	ramp.petal = {
		a: must(slot[`petal_${def.petals[0]}`], 'petal slot'),
		n: def.petals.length,
	};
	for (const r of def.cycled) addRamp(r);

	const level: number[] = [];
	const core: number[] = [];
	const halo: number[] = [];
	def.levels.forEach((name, i) => {
		const c: Lab = toLab(hex(colourOf(name)));
		level.push(must(slot[name], `slot ${name}`));
		slot[`core${i}`] = add(
			fromLab(mixLab(c, toLab(hex(def.core.toward)), def.core.amount)),
			null,
		);
		core.push(must(slot[`core${i}`], 'core'));
		slot[`halo${i}`] = add(
			fromLab(mixLab(c, toLab(hex(def.halo.toward)), def.halo.amount)),
			null,
		);
		halo.push(must(slot[`halo${i}`], 'halo'));
	});

	const tone = (h: string): number => add(hex(h), null);
	const tones = {
		standard: {
			four: def.night.standard.four.map(tone),
			two: def.night.standard.two.map(tone),
		},
		hard: {
			four: def.night.hard.four.map(tone),
			two: def.night.hard.two.map(tone),
		},
	};
	if (rgb.length > LIMIT) throw new Error(`palette too large: ${rgb.length}`);

	return { rgb, slot, ramp, rampOf, tones, lantern: { level, core, halo } };
}
