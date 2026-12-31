import { clamp } from './math.ts';
import type { PlaceMeta } from './place.ts';

export interface View {
	k: number;
	vw: number;
	vh: number;
}

export interface Viewport {
	vw: number;
	vh: number;
	vy: number;
	back: number;
}

export type LayerSlot =
	'front' | 'lights' | 'line' | 'near' | 'mid' | 'far' | 'clouds' | 'sky';

export const STACK: readonly LayerSlot[] = [
	'front',
	'lights',
	'line',
	'near',
	'mid',
	'far',
	'clouds',
	'sky',
];

export const POLE_AT = 0.47;

const MAX_W = 640;
const MAX_H = 422;
const MIN_W = 195;
const MIN_H = 225;

const size = (v: number): number => (Number.isFinite(v) && v > 0 ? v : 0);

export function viewOf(deviceW: number, deviceH: number): View {
	const w = size(deviceW);
	const h = size(deviceH);
	const k = Math.max(1, Math.ceil(w / MAX_W), Math.ceil(h / MAX_H));
	return {
		k,
		vw: clamp(Math.ceil(w / k), MIN_W, MAX_W),
		vh: clamp(Math.ceil(h / k), MIN_H, MAX_H),
	};
}

export function viewportOf(
	meta: PlaceMeta,
	vw: number,
	vh: number,
	poleAt = POLE_AT,
	above = 0,
): Viewport {
	return {
		vw,
		vh,
		vy: clamp(
			Math.round(meta.poles.top - poleAt * vh),
			0 - above,
			meta.height - vh,
		),
		back: clamp(meta.sun - Math.round(0.7 * vw), 0, meta.backWidth - vw),
	};
}

export function offsetsOf(
	meta: PlaceMeta,
	vp: Viewport,
	cam: number,
	t: number,
	out: Int32Array,
): Int32Array {
	const { vw, vh, vy, back } = vp;
	const set = (slot: LayerSlot, ox: number, oy: number) => {
		const i = STACK.indexOf(slot) * 2;
		out[i] = ox;
		out[i + 1] = oy;
	};
	set('front', Math.round(cam * meta.parallax.front), meta.size.front.h - vh);
	set('lights', cam, vy);
	set('line', cam, vy);
	set('near', cam, vy);
	set('mid', Math.round(cam * meta.parallax.mid), vy);
	set('far', back + Math.round(cam * meta.parallax.far), vy);
	set(
		'clouds',
		Math.min(
			meta.size.clouds.w - vw,
			back + Math.round(cam * meta.parallax.clouds + t * meta.cloudDrift),
		),
		vy,
	);
	set('sky', back, vy);
	return out;
}
