import type { Actor } from './actor.ts';
import type { Canvas, Layer } from './layer.ts';
import type { Palette, Ramp } from './palette.ts';
import type { TitleArt } from './title.ts';

export type LayerName =
	'sky' | 'clouds' | 'far' | 'mid' | 'near' | 'line' | 'front';

export const LAYERS: readonly LayerName[] = [
	'sky',
	'clouds',
	'far',
	'mid',
	'near',
	'line',
	'front',
];

export interface PlaceMeta {
	id: string;
	height: number;
	shore: number;
	sun: number;
	backWidth: number;
	size: Record<LayerName, { w: number; h: number }>;
	poles: {
		x0: number;
		gap: number;
		count: number;
		top: number;
		arm: number;
	};
	span: number;
	seat: { dx: number; dy: number };
	arc: number;
	lantern: { dx: number; dy: number };
	parallax: { clouds: number; far: number; mid: number; front: number };
	cloudDrift: number;
	birds: [x: number, y: number, pole: number][];
	glitter: { rows: number; ramp: string } | null;
	smoke: { ramp: string } | null;
	fireflies: {
		count: number;
		top: number;
		band: number;
		ramp: string;
	} | null;
	night: Record<string, [base: number, slope: number]>;
}

export function poleX(meta: PlaceMeta, i: number): number {
	return meta.poles.x0 + meta.poles.gap * i;
}

export interface PlaceData {
	rgb: [number, number, number][];
	slot: Record<string, number>;
	ramp: Record<string, Ramp>;
	rampOf: (string | null)[];
	lantern: { level: number[]; core: number[]; halo: number[] };
	chimneys: [number, number][];
	ground: number[];
	plans: number[];
	sixteen: number[];
	fill: number;
	flat: number;
	bytes: number;
}

export interface PlacePixels {
	layers: Record<LayerName, Layer>;
	lights: Canvas;
}

export interface World extends PlacePixels {
	meta: PlaceMeta;
	palette: Palette;
	plans: Uint8Array;
	lantern: PlaceData['lantern'];
	chimneys: [number, number][];
	ground: number[];
	fill: number;
	flat: number;
}

export interface SceneTheme {
	place: { meta: PlaceMeta; data: PlaceData; url: string };
	actor: Actor;
	title: TitleArt;
}

export function worldOf(
	meta: PlaceMeta,
	data: PlaceData,
	pixels: PlacePixels,
): World {
	return {
		meta,
		layers: pixels.layers,
		lights: pixels.lights,
		palette: {
			rgb: data.rgb,
			slot: data.slot,
			ramp: data.ramp,
			rampOf: data.rampOf,
		},
		plans: Uint8Array.from(data.plans),
		lantern: data.lantern,
		chimneys: data.chimneys,
		ground: data.ground,
		fill: data.fill,
		flat: data.flat,
	};
}
