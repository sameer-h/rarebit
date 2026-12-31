import type { Actor } from './actor.ts';
import { NONE } from './layer.ts';
import { bayer, hash } from './math.ts';
import type { World } from './place.ts';
import { type LayerSlot, STACK, type Viewport } from './view.ts';

export interface Bird {
	x: number;
	y: number;
	fly: boolean;
	wing: number;
}

export interface Spark {
	x: number;
	y: number;
	c: number;
}

export interface Moving {
	cam: number;
	t: number;
	actor: { x: number; y: number; pose: unknown } | null;
	birds: readonly Bird[];
	sparks: readonly Spark[];
}

function covered(
	w: World,
	offsets: Int32Array,
	slots: readonly LayerSlot[],
	x: number,
	y: number,
): boolean {
	for (const slot of slots) {
		const layer = slot === 'lights' ? w.lights : w.layers[slot];
		const i = STACK.indexOf(slot) * 2;
		const lx = x + (offsets[i] ?? 0);
		const ly = y + (offsets[i + 1] ?? 0);
		if (lx < 0 || ly < 0 || lx >= layer.w || ly >= layer.h) continue;
		if (layer.px[ly * layer.w + lx] !== NONE) return true;
	}
	return false;
}

const OVER_GLITTER: readonly LayerSlot[] = ['mid', 'near', 'line', 'lights'];
const OVER_SMOKE: readonly LayerSlot[] = ['near', 'line', 'lights'];

export function drawOverlay(
	w: World,
	actor: Actor,
	vp: Viewport,
	offsets: Int32Array,
	m: Moving,
	out: Uint8Array,
): Uint8Array {
	const { vw, vh, vy, back } = vp;
	const { cam } = m;
	out.fill(NONE);

	const glitter = w.meta.glitter;
	const shim = glitter ? w.palette.ramp[glitter.ramp] : undefined;
	if (glitter && shim) {
		const shore = w.meta.shore;
		const sunX = w.meta.sun - back;
		for (let y = shore + 1 - vy; y < shore + 1 + glitter.rows - vy; y++) {
			if (y < 0 || y >= vh) continue;
			const d = y + vy - shore;
			const half = 5 + d * 2.1;
			for (
				let x = Math.max(0, Math.floor(sunX - half));
				x <= Math.min(vw - 1, sunX + half);
				x++
			) {
				const fall = 1 - Math.abs(x - sunX) / half;
				if (
					hash(x >> 1, y, 7) < 0.1 + 0.42 * fall * fall &&
					!covered(w, offsets, OVER_GLITTER, x, y)
				)
					out[y * vw + x] = shim.a + ((x * 3 + y * 5) % shim.n);
			}
		}
	}

	const smoke = w.meta.smoke;
	const ramp = smoke ? w.palette.ramp[smoke.ramp] : undefined;
	if (smoke && ramp) {
		const midX = offsets[STACK.indexOf('mid') * 2] ?? 0;
		for (const [cx, cy] of w.chimneys)
			for (let k = 0; k < 30; k++) {
				const x =
					cx -
					midX +
					Math.round(
						k * 0.4 + Math.sin((k + m.t / 260) / 3.6) * (0.6 + k * 0.05),
					);
				const y = cy - vy - k;
				const fade = 1 - k / 30;
				for (let i = 0; i < 1 + (k > 12 ? 1 : 0) + (k > 28 ? 1 : 0); i++)
					if (
						x + i >= 0 &&
						x + i < vw &&
						y >= 0 &&
						y < vh &&
						(k < 14 || fade * 1.6 > bayer(x + i, y) + 0.1) &&
						!covered(w, offsets, OVER_SMOKE, x + i, y)
					)
						out[y * vw + x + i] =
							ramp.a + Math.min(ramp.n - 1, Math.floor(fade * ramp.n));
			}
	}

	const dark = w.palette.ramp.wood?.a ?? 0;
	for (const b of m.birds) {
		const x = Math.round(b.x - cam);
		const y = Math.round(b.y - vy);
		const dot = (i: number, j: number) => {
			if (x + i >= 0 && x + i < vw && y + j >= 0 && y + j < vh)
				out[(y + j) * vw + x + i] = dark;
		};
		if (b.fly) {
			const up = b.wing ? -1 : 1;
			dot(0, 0);
			dot(-1, 0);
			dot(1, 0);
			dot(-2, up);
			dot(2, up);
			dot(-3, up * 2);
			dot(3, up * 2);
		} else {
			dot(0, 0);
			dot(-1, 0);
			dot(0, -1);
			dot(-1, -1);
			dot(1, -2);
			dot(0, -2);
			dot(-2, 1);
		}
	}

	if (m.actor)
		actor.draw(
			(x, y, name) => {
				const sx = x - Math.round(cam);
				const sy = y - vy;
				const slot = w.palette.slot[name];
				if (slot !== undefined && sx >= 0 && sy >= 0 && sx < vw && sy < vh)
					out[sy * vw + sx] = slot;
			},
			Math.round(m.actor.x),
			Math.round(m.actor.y),
			m.actor.pose,
		);

	for (const s of m.sparks) {
		const x = Math.round(s.x - cam);
		const y = Math.round(s.y - vy);
		if (x >= 0 && y >= 0 && x < vw && y < vh) out[y * vw + x] = s.c;
	}

	const fireflies = w.meta.fireflies;
	const fl = fireflies ? w.palette.ramp[fireflies.ramp] : undefined;
	if (fireflies && fl)
		for (let k = 0; k < fireflies.count; k++) {
			const wx = hash(k, 1, 9) * w.layers.near.w;
			const wy = fireflies.top + hash(k, 2, 9) * fireflies.band;
			const x = Math.round(wx + Math.sin(m.t / 1700 + k) * 7 - cam);
			const y = Math.round(wy + Math.cos(m.t / 1300 + k * 2) * 4 - vy);
			if (Math.sin(m.t / 420 + (k % fl.n) * 1.7) <= 0.12) continue;
			if (x >= 0 && y >= 0 && x < vw && y < vh)
				out[y * vw + x] = fl.a + (k % fl.n);
		}
	return out;
}
