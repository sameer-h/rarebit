import { type Circle, FLAT, FULL, inCircle } from './depth.ts';
import type { FrameData } from './frame.ts';
import { NONE } from './layer.ts';
import { cell } from './math.ts';
import type { World } from './place.ts';
import { STACK, type Viewport } from './view.ts';

type Size = Pick<Viewport, 'vw' | 'vh'>;

const SLOT_OF = new Map(STACK.map((s, i) => [s, i * 2] as const));

export function refIndices(
	w: World,
	vp: Size,
	offsets: Int32Array,
	overlay: Uint8Array,
	idx: Uint8Array,
	cells: Uint8Array,
): void {
	const { vw, vh } = vp;
	const o = (slot: (typeof STACK)[number], k: number) =>
		offsets[(SLOT_OF.get(slot) ?? 0) + k] ?? 0;
	const order = [
		{ layer: w.layers.front, ox: o('front', 0), oy: o('front', 1) },
		null,
		{ layer: w.lights, ox: o('lights', 0), oy: o('lights', 1) },
		{ layer: w.layers.line, ox: o('line', 0), oy: o('line', 1) },
		{ layer: w.layers.near, ox: o('near', 0), oy: o('near', 1) },
		{ layer: w.layers.mid, ox: o('mid', 0), oy: o('mid', 1) },
		{ layer: w.layers.far, ox: o('far', 0), oy: o('far', 1) },
		{ layer: w.layers.clouds, ox: o('clouds', 0), oy: o('clouds', 1) },
		{ layer: w.layers.sky, ox: o('sky', 0), oy: o('sky', 1) },
	];
	for (let y = 0; y < vh; y++)
		for (let x = 0; x < vw; x++) {
			const at = y * vw + x;
			let v = w.fill;
			let cx = x;
			let cy = y;
			for (const entry of order) {
				if (!entry) {
					const p = overlay[at] ?? NONE;
					if (p !== NONE) {
						v = p;
						break;
					}
					continue;
				}
				const lx = x + entry.ox;
				const ly = y + entry.oy;
				if (lx < 0 || ly < 0 || lx >= entry.layer.w || ly >= entry.layer.h)
					continue;
				const p = entry.layer.px[ly * entry.layer.w + lx] ?? NONE;
				if (p !== NONE) {
					v = p;
					cx = lx;
					cy = ly;
					break;
				}
			}
			idx[at] = v;
			cells[at] = cell(cx, cy);
		}
}

export function refRgba(
	w: World,
	vp: Size,
	idx: Uint8Array,
	cells: Uint8Array,
	palette: Uint8Array,
	outside: number,
	circle: Circle | null,
	fade: number,
	rgba: Uint8Array,
): Uint8Array {
	const { vw, vh } = vp;
	const f = (w.flat & 255) * 4;
	const fr = palette[f] ?? 0;
	const fg = palette[f + 1] ?? 0;
	const fb = palette[f + 2] ?? 0;
	const back = 256 - fade;
	for (let y = 0; y < vh; y++)
		for (let x = 0; x < vw; x++) {
			const at = y * vw + x;
			const look = circle && inCircle(circle, x, y) ? circle.inside : outside;
			let i = idx[at] ?? 0;
			if (look === FLAT) i = w.flat;
			else if (look !== FULL) {
				const t = look * 768;
				const level = w.plans[t + 512 + i] ?? 0;
				i =
					(cells[at] ?? 0) < level
						? (w.plans[t + 256 + i] ?? 0)
						: (w.plans[t + i] ?? 0);
			}
			const c = i * 4;
			rgba[at * 4] = ((palette[c] ?? 0) * fade + fr * back) >> 8;
			rgba[at * 4 + 1] = ((palette[c + 1] ?? 0) * fade + fg * back) >> 8;
			rgba[at * 4 + 2] = ((palette[c + 2] ?? 0) * fade + fb * back) >> 8;
			rgba[at * 4 + 3] = 255;
		}
	return rgba;
}

export function renderFrame(
	w: World,
	f: FrameData,
	rgba: Uint8Array,
): Uint8Array {
	const size = { vw: f.vw, vh: f.vh };
	const idx = new Uint8Array(f.vw * f.vh);
	const cells = new Uint8Array(f.vw * f.vh);
	refIndices(w, size, f.offsets, f.overlay, idx, cells);
	return refRgba(
		w,
		size,
		idx,
		cells,
		f.palette,
		f.outside,
		f.circle,
		f.fade,
		rgba,
	);
}
