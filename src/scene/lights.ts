import { NONE } from './layer.ts';
import { bayer } from './math.ts';
import { shift } from './palette.ts';
import { type PlaceMeta, poleX, type World } from './place.ts';

export type Lamps = readonly (number | null)[];

const REACH = 76;

function lanternAt(meta: PlaceMeta, pole: number): [x: number, y: number] {
	return [
		poleX(meta, pole) + meta.lantern.dx,
		meta.poles.arm + meta.lantern.dy,
	];
}

export function lampSpan(meta: PlaceMeta, pole: number): [number, number] {
	const [x] = lanternAt(meta, pole);
	return [x - REACH, x + REACH];
}

export function bakeLights(
	w: World,
	lamps: Lamps,
	glow: (pole: number) => number,
	x0: number,
	x1: number,
): void {
	const { px, w: width, h: height } = w.lights;
	const near = w.layers.near.px;
	const line = w.layers.line.px;
	const from = Math.max(0, x0);
	const to = Math.min(width, x1);
	for (let y = 0; y < height; y++)
		px.fill(NONE, y * width + from, y * width + to);

	const lit: { pole: number; level: number; x: number; y: number }[] = [];
	for (let pole = 0; pole < lamps.length; pole++) {
		const level = lamps[pole];
		if (level == null) continue;
		const [x, y] = lanternAt(w.meta, pole);
		lit.push({ pole, level, x, y });
	}

	for (const ln of lit) {
		const gy = w.ground[ln.pole] ?? 0;
		const g = glow(ln.pole);
		const xa = Math.max(from, ln.x - REACH);
		const xb = Math.min(to, ln.x + REACH);
		for (let y = Math.max(0, ln.y - 34); y < Math.min(height, gy + 30); y++)
			for (let x = xa; x < xb; x++) {
				const at = y * width + x;
				const idx = px[at] !== NONE ? (px[at] ?? NONE) : (near[at] ?? NONE);
				const name = w.palette.rampOf[idx];
				if (name !== 'grass' && name !== 'leaf' && name !== 'road') continue;
				const dg = Math.hypot((x - ln.x) / 70, (y - gy) / 20);
				const da = Math.hypot((x - ln.x) / 42, (y - ln.y) / 38);
				const s = Math.max(0, 1 - dg) ** 1.4 * 7 + Math.max(0, 1 - da) ** 2 * 5;
				const add = s * g;
				const whole = Math.floor(add);
				px[at] = shift(
					w.palette,
					idx,
					whole + (add - whole > bayer(x, y) ? 1 : 0),
				);
			}
	}

	for (let y = 0; y < height; y++)
		for (let x = from; x < to; x++) {
			const at = y * width + x;
			if (px[at] === NONE) continue;
			if (line[at] !== NONE || px[at] === near[at]) px[at] = NONE;
		}

	for (const ln of lit) {
		const g = glow(ln.pole);
		const core = w.lantern.core[ln.level] ?? NONE;
		const halo = w.lantern.halo[ln.level] ?? NONE;
		const col = w.lantern.level[ln.level] ?? NONE;
		for (let dy = -13; dy <= 13; dy++)
			for (let dx = -13; dx <= 13; dx++) {
				const x = ln.x + dx;
				const y = ln.y + dy;
				if (x < from || y < 0 || x >= to || y >= height) continue;
				const d = Math.hypot(dx, dy * 1.05);
				const inGlass = Math.abs(dx) <= 2 && dy >= -3 && dy <= 2;
				if (inGlass) {
					px[y * width + x] =
						Math.abs(dx) <= 1 && dy >= -2 && dy <= 1 ? core : col;
					continue;
				}
				const reach = 12.5 * g;
				if (d > reach) continue;
				const strength = (1 - d / reach) ** 1.6;
				if (strength > bayer(x, y) * 1.15)
					px[y * width + x] = d < 5.5 * g && strength > 0.62 ? col : halo;
			}
		const px13 = ln.x - 13;
		if (px13 < from || px13 >= to) continue;
		for (let j = 0; j < 34; j++) {
			const y = ln.y + 4 + j;
			if (y < 0 || y >= height) continue;
			if ((1 - j / 34) * g > bayer(px13, y)) {
				const at = y * width + px13;
				const showing =
					px[at] !== NONE ? px[at] : line[at] !== NONE ? line[at] : near[at];
				px[at] = shift(w.palette, showing ?? NONE, 3);
			}
		}
	}
}
