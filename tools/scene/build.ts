import { gzipSync } from 'node:zlib';
import type { Layer } from '../../src/scene/layer.ts';
import type { Palette } from '../../src/scene/palette.ts';
import {
	LAYERS,
	type LayerName,
	type PlaceData,
	type PlaceMeta,
} from '../../src/scene/place.ts';
import { type BuiltPalette, buildPalette, type PaletteDef } from './palette.ts';
import { buildPlans, type PlanSet } from './plans.ts';

export interface Painted {
	layers: Record<LayerName, Layer>;
	chimneys: [number, number][];
	ground: number[];
}

export interface BuiltPlace {
	palette: BuiltPalette;
	painted: Painted;
	plans: PlanSet;
}

export function buildPlace(
	game: ReadonlyMap<string, string>,
	def: PaletteDef,
	meta: PlaceMeta,
	paint: (pal: Palette) => Painted,
): BuiltPlace {
	const palette = buildPalette(game, def);
	const painted = paint(palette);
	return {
		palette,
		painted,
		plans: buildPlans(palette, painted.layers, meta.night),
	};
}

function slotIndex(built: BuiltPlace, name: string): number {
	const i = built.palette.slot[name];
	if (i === undefined) throw new Error(`no slot ${name}`);
	return i;
}

export function packPlace(built: BuiltPlace): {
	bin: Uint8Array<ArrayBuffer>;
	data: PlaceData;
} {
	const { palette, painted, plans } = built;
	const raw = Buffer.concat(LAYERS.map((n) => painted.layers[n].px));
	const sky = palette.ramp.sky;
	if (!sky) throw new Error('no sky ramp');
	return {
		bin: new Uint8Array(gzipSync(raw, { level: 9 })),
		data: {
			rgb: palette.rgb,
			slot: palette.slot,
			ramp: palette.ramp,
			rampOf: palette.rampOf,
			lantern: palette.lantern,
			chimneys: painted.chimneys,
			ground: painted.ground,
			plans: Array.from(plans.tables),
			sixteen: plans.sixteen,
			fill: sky.a,
			flat: slotIndex(built, 'k0'),
			bytes: raw.length,
		},
	};
}
