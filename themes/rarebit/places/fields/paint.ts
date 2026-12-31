import {
	type Canvas,
	type Layer,
	makeLayer,
	NONE,
} from '../../../../src/scene/layer.ts';
import {
	bayer,
	clamp,
	fbm,
	gauss,
	hash,
	sag,
	vnoise,
} from '../../../../src/scene/math.ts';
import { type Palette, pick, shift } from '../../../../src/scene/palette.ts';
import { type LayerName, poleX } from '../../../../src/scene/place.ts';
import { fieldsMeta } from './meta.ts';

const H = fieldsMeta.height;
const SHORE = fieldsMeta.shore;
const SUN = fieldsMeta.sun;
const BACK_W = fieldsMeta.backWidth;
const FAR_W = fieldsMeta.size.far.w;

function skyValue(x: number, y: number): number {
	const t = clamp(y / SHORE, 0, 1);
	const glow = gauss(x - SUN, 170);
	const ang = Math.atan2(SHORE + 26 - y, x - SUN);
	const ray =
		vnoise(ang * 11, 0, 8) > 0.56
			? gauss(Math.hypot(x - SUN, SHORE + 26 - y), 250) * t
			: 0;
	return (
		t ** 1.22 +
		0.105 * glow * t * t +
		0.045 * (fbm(x / 170, y / 55, 7, 3) - 0.5) * (0.35 + t) -
		0.012 +
		0.03 * ray
	);
}

export function paintSky(pal: Palette): Canvas {
	const l = makeLayer(fieldsMeta.size.sky.w, fieldsMeta.size.sky.h);
	for (let y = 0; y < H; y++)
		for (let x = 0; x < BACK_W; x++)
			l.px[y * BACK_W + x] = pick(
				pal,
				'sky',
				skyValue(x, Math.min(y, SHORE)),
				x,
				y,
			);
	const st = pal.ramp.star;
	if (!st) throw new Error('no ramp star');
	for (let y = 0; y < 205; y++)
		for (let x = 0; x < BACK_W; x++) {
			const v = skyValue(x, y);
			if (v > 0.5) continue;
			const band = gauss(y - 20 - (x - 200) * 0.22, 26);
			const chance = (0.0032 + 0.012 * band) * (1 - v / 0.5);
			const hsh = hash(x, y, 3);
			if (hsh < chance)
				l.px[y * BACK_W + x] = st.a + Math.floor(hash(x, y, 4) * st.n);
			if (hsh < chance * 0.07 && y > 3) {
				for (const [dx, dy] of [
					[1, 0],
					[-1, 0],
					[0, 1],
					[0, -1],
				] as const)
					l.set(x + dx, y + dy, st.a + 1);
				l.px[y * BACK_W + x] = st.a + st.n - 1;
			}
		}
	const moon = [
		'..XXX....',
		'.XXX.....',
		'XXX......',
		'XXX......',
		'XXX......',
		'XXXX.....',
		'.XXXX...X',
		'..XXXXXXX',
		'...XXXXX.',
	];
	const mx = SUN + 58;
	const my = 72;
	const k4 = pal.slot.k4 ?? NONE;
	const b8 = pal.slot.b8 ?? NONE;
	for (let y = -5; y <= 13; y++)
		for (let x = -4; x <= 12; x++)
			if ((x - 4.5) ** 2 + (y - 4) ** 2 <= 30)
				l.set(mx + x, my + y, shift(pal, l.get(mx + x, my + y), 1));
	moon.forEach((row, j) => {
		[...row].forEach((c, i) => {
			if (c === 'X') l.set(mx + i, my + j, i === 0 || j === 8 ? k4 : b8);
		});
	});
	return l;
}

export function paintClouds(pal: Palette): Canvas {
	const w = BACK_W + 80;
	const l = makeLayer(w, SHORE + 2);
	const edge = (y: number) =>
		0.565 -
		0.15 * gauss(y - 180, 46) -
		0.05 * gauss(y - 124, 28) +
		0.3 * clamp((y - SHORE + 16) / 16, 0, 1) +
		0.4 * clamp((96 - y) / 30, 0, 1);
	const dens = (x: number, y: number) => fbm(x / 118, y / 25, 21, 5);
	for (let y = 60; y <= SHORE; y++)
		for (let x = 0; x < w; x++) {
			const d = dens(x, y);
			const th = edge(y);
			if (d <= th) {
				continue;
			}
			const depth = clamp((d - th) / 0.16, 0, 1);
			const below = clamp((edge(y + 4) - dens(x, y + 4)) * 9 + 0.25, 0, 1);
			const above = clamp((edge(y - 3) - dens(x, y - 3)) * 9, 0, 1);
			const near = gauss(x - SUN, 250);
			const low = clamp((y - 120) / 110, 0, 1);
			const v =
				0.16 +
				0.1 * low +
				below * (0.34 + 0.42 * near) * (0.45 + 0.55 * low) +
				0.16 * near * low -
				0.13 * above +
				0.07 * (vnoise(x / 9, y / 5, 5) - 0.5) +
				0.05 * (1 - depth);
			l.px[y * w + x] = pick(pal, 'cloud', v, x, y);
		}
	return l;
}

const rangeA = (x: number) =>
	SHORE -
	3 -
	(36 * fbm(x / 150, 0, 31, 3) +
		26 * (1 - Math.abs(2 * vnoise(x / 74, 0, 32) - 1)) +
		5 * vnoise(x / 17, 0, 34) +
		18 * gauss(x - 590, 80)) *
		(1 - 0.86 * gauss(x - SUN, 78));
const rangeB = (x: number) =>
	SHORE -
	1 -
	(15 * fbm(x / 95, 0, 36, 3) +
		7 * vnoise(x / 26, 0, 37) +
		10 * gauss(x - 650, 70) +
		9 * gauss(x - 280, 60)) *
		(1 - 0.93 * gauss(x - SUN, 100));

export function paintFar(pal: Palette): Canvas {
	const l = makeLayer(FAR_W, H);
	const win = pal.ramp.win;
	const city = pal.ramp.city;
	if (!win || !city) throw new Error('no ramp win or city');
	for (let x = 0; x < FAR_W; x++) {
		const top = rangeA(x);
		const dir = x < SUN ? 1 : -1;
		const facing = clamp((rangeA(x + dir * 7) - top) / 7, -1, 1);
		for (let y = Math.round(top); y <= SHORE; y++) {
			const down = (y - top) / (SHORE - top + 1);
			const streak =
				vnoise(x / 3 + (y - top) * 0.35 * dir, (y - top) / 15, 41) - 0.5;
			const v =
				0.26 +
				0.42 * down +
				0.3 * Math.max(0, facing) * (1 - down * 0.5) -
				0.16 * Math.max(0, -facing) +
				0.1 * streak * (1 - down) +
				0.16 * gauss(x - SUN, 150);
			l.px[y * FAR_W + x] = pick(pal, 'far', v, x, y);
		}
	}
	for (let x = 0; x < FAR_W; x++) {
		const top = rangeB(x);
		const dir = x < SUN ? 1 : -1;
		const facing = clamp((rangeB(x + dir * 5) - top) / 5, -1, 1);
		for (let y = Math.round(top); y <= SHORE; y++) {
			const down = (y - top) / (SHORE - top + 1);
			const rim = y - top < 1.2 ? 0.34 * gauss(x - SUN, 220) : 0;
			const trees = vnoise(x / 2.2, y / 2.2, 43) - 0.5;
			const v =
				0.3 +
				0.3 * down +
				0.24 * Math.max(0, facing) +
				rim +
				0.16 * trees +
				0.1 * gauss(x - SUN, 130);
			l.px[y * FAR_W + x] = pick(pal, 'ridge', v, x, y);
		}
	}
	let x = 70;
	while (x < 262) {
		const big = hash(x, 0, 51) < 0.24;
		const w = big
			? 6 + Math.floor(hash(x, 1, 51) * 6)
			: 4 + Math.floor(hash(x, 2, 51) * 8);
		const h = big
			? 26 + Math.floor(hash(x, 3, 51) * 22)
			: 6 + Math.floor(hash(x, 4, 51) * 15);
		for (let j = 0; j <= h; j++)
			for (let i = 0; i < w; i++) {
				const yy = SHORE - h + j;
				const v =
					0.1 + 0.55 * (j / h) + (i === w - 1 ? 0.3 : 0) + (j === 0 ? 0.2 : 0);
				l.set(x + i, yy, pick(pal, 'city', v, x + i, yy));
			}
		if (big) {
			const cut = 2 + Math.floor(hash(x, 5, 51) * 2);
			l.rect(x + 1, SHORE - h - cut, w - 2, cut, city.a + 2);
			l.line(
				x + (w >> 1),
				SHORE - h - cut - 7,
				x + (w >> 1),
				SHORE - h - cut,
				city.a + 3,
			);
			l.set(x + (w >> 1), SHORE - h - cut - 8, pal.slot.r2 ?? NONE);
		}
		for (let wy = SHORE - h + 2; wy < SHORE - 1; wy += 3)
			for (let wx = x + 1; wx < x + w - 1; wx += 2) {
				const r = hash(wx, wy, 52);
				if (r < 0.26)
					l.set(wx, wy, win.a + Math.floor(hash(wx, wy, 53) * win.n));
			}
		x += w + Math.floor(hash(x, 6, 51) * 3);
	}
	for (let y = SHORE + 1; y < SHORE + 48; y++) {
		const d = y - SHORE;
		for (let xx = 0; xx < FAR_W; xx++) {
			const wob =
				Math.sin(y * 2.3 + vnoise(xx / 31, y / 3, 61) * 7) * (0.5 + d * 0.16);
			const sx = Math.round(xx + wob + (d % 2 ? 0.6 : -0.6));
			const sy = Math.round(SHORE - d * 1.75);
			const src = l.get(sx, sy);
			let out: number;
			if (src !== NONE && sy <= SHORE)
				out =
					pal.rampOf[src] === 'win'
						? hash(sx, y, 62) < 0.6
							? src
							: shift(
									pal,
									pick(
										pal,
										'sky',
										skyValue(Math.min(sx, BACK_W - 1), sy),
										xx,
										y,
									),
									-3,
								)
						: shift(pal, src, -1);
			else
				out = pick(
					pal,
					'sky',
					skyValue(clamp(sx, 0, BACK_W - 1), Math.max(0, sy)) * 0.93 -
						0.035 -
						0.004 * d,
					xx,
					y,
				);
			if (vnoise(xx / 13, y * 1.7, 63) > 0.74 - 0.004 * d)
				out = shift(pal, out, -2);
			l.px[y * FAR_W + xx] = out;
		}
	}
	for (let y = SHORE - 4; y <= SHORE + 2; y++)
		for (let x = 0; x < FAR_W; x++) {
			const p = l.px[y * FAR_W + x] ?? NONE;
			if (
				bayer(x, y) < 0.5 - 0.11 * Math.abs(y - SHORE + 1) &&
				p !== NONE &&
				pal.rampOf[p] !== 'win'
			)
				l.px[y * FAR_W + x] = shift(pal, p, 2);
		}
	return l;
}

const MID_W = fieldsMeta.size.mid.w;
const NEAR_W = fieldsMeta.size.near.w;
const FRONT_W = fieldsMeta.size.front.w;
const FRONT_H = fieldsMeta.size.front.h;
const POLE_TOP = fieldsMeta.poles.top;
const ARM_Y = fieldsMeta.poles.arm;

function rampOf(pal: Palette, name: string) {
	const r = pal.ramp[name];
	if (!r) throw new Error(`no ramp ${name}`);
	return r;
}

interface TreeOptions {
	rim?: number;
	dark?: number;
}

function tree(
	pal: Palette,
	l: Canvas,
	cx: number,
	base: number,
	tall: number,
	seed: number,
	opts?: TreeOptions,
) {
	const o = opts || {};
	const wood = rampOf(pal, 'wood');
	const cy = base - tall * 0.66;
	const blobs: [number, number, number][] = [];
	const n = 9 + Math.floor(hash(seed, 1, 71) * 6);
	for (let i = 0; i < n; i++) {
		const a = hash(seed, i, 72) * Math.PI * 2;
		const rr = Math.sqrt(hash(seed, i, 73));
		blobs.push([
			cx + Math.cos(a) * rr * tall * 0.3,
			cy + Math.sin(a) * rr * tall * 0.24,
			tall * (0.12 + 0.11 * hash(seed, i, 74)),
		]);
	}
	const trunkTop = cy + tall * 0.1;
	for (let y = Math.round(trunkTop); y <= base; y++) {
		const t = (y - trunkTop) / (base - trunkTop);
		const half =
			0.8 + t * tall * 0.035 + (t > 0.9 ? (t - 0.9) * tall * 0.3 : 0);
		const lean = Math.sin(t * 2 + seed) * tall * 0.012;
		for (
			let x = Math.floor(cx + lean - half);
			x <= Math.ceil(cx + lean + half);
			x++
		) {
			const side = (x - (cx + lean)) / (half + 0.01);
			l.set(
				x,
				y,
				pick(
					pal,
					'wood',
					0.16 + (side > 0.45 ? 0.5 : 0) + 0.1 * hash(x, y, 75),
					x,
					y,
				),
			);
		}
	}
	l.line(
		cx,
		trunkTop + tall * 0.12,
		cx - tall * 0.17,
		cy + tall * 0.02,
		wood.a + 1,
	);
	l.line(
		cx,
		trunkTop + tall * 0.06,
		cx + tall * 0.19,
		cy - tall * 0.02,
		wood.a + 1,
	);
	const lx = 0.86;
	const ly = 0.5;
	const x0 = Math.floor(cx - tall * 0.56);
	const x1 = Math.ceil(cx + tall * 0.56);
	const y0 = Math.floor(cy - tall * 0.5);
	const y1 = Math.ceil(cy + tall * 0.42);
	for (let y = y0; y <= y1; y++)
		for (let x = x0; x <= x1; x++) {
			let best = -1;
			let bx = 0;
			let by = 0;
			let br = 1;
			for (const [px, py, pr] of blobs) {
				const m = 1 - Math.hypot(x - px, (y - py) * 1.15) / pr;
				if (m > best) {
					best = m;
					bx = px;
					by = py;
					br = pr;
				}
			}
			if (best < 0.05 + 0.26 * hash(x, y, 76 + seed)) continue;
			if (best < 0.5 && hash(x >> 1, y >> 1, 77 + seed) < 0.1) continue;
			const nx = (x - bx) / br;
			const ny = (y - by) / br;
			const light = nx * lx + ny * ly;
			const whole =
				((x - cx) / (tall * 0.5)) * lx + ((y - cy) / (tall * 0.4)) * ly;
			let v =
				0.2 +
				0.22 * Math.max(0, light) +
				0.2 * Math.max(0, whole) +
				0.16 * (hash(x, y, 78) - 0.5) +
				0.1 * (vnoise(x / 2.5, y / 2.5, 79) - 0.5);
			if (best < 0.36 && light > 0.12)
				v += (0.3 + 0.2 * light) * (o.rim == null ? 1 : o.rim);
			if (o.dark) v *= o.dark;
			l.set(x, y, pick(pal, 'leaf', v, x, y));
		}
}

const midTop = (x: number) =>
	274 -
	11 * fbm(x / 130, 0, 81, 3) -
	5 * vnoise(x / 34, 0, 82) +
	8 * gauss(x - 470, 130) -
	5 * gauss(x - 860, 150);

function paintMid(pal: Palette): {
	layer: Canvas;
	chimneys: [number, number][];
} {
	const l = makeLayer(MID_W, H);
	const win = rampOf(pal, 'win');
	const wallRamp = rampOf(pal, 'wall');
	for (let x = 0; x < MID_W; x++) {
		const top = midTop(x);
		for (let y = Math.round(top); y < 316; y++) {
			const d = y - top;
			const rim = d < 1.5 ? 0.5 : d < 3 ? 0.16 : 0;
			const rows =
				(d * 1.3 + x * 0.21 + 3 * vnoise(x / 40, y / 9, 83)) % 6 < 1 ? 0.09 : 0;
			const patch = fbm(x / 70, y / 16, 84, 3) > 0.55 ? 0.1 : 0;
			const strip =
				Math.floor((x + d * 2.2 + 30 * vnoise(x / 90, 0, 87)) / 34) % 3 === 0
					? 0.1
					: 0;
			const mist =
				0.55 * gauss(y - 287, 5.5) * (0.3 + 1.1 * fbm(x / 60, y / 5, 88, 3));
			const v =
				0.5 -
				0.014 * d +
				rim * (0.5 + 0.5 * gauss(x * 3.3 - 1300, 1500)) +
				rows +
				patch +
				strip +
				mist +
				0.06 * (hash(x, y, 85) - 0.5);
			l.px[y * MID_W + x] = pick(pal, 'hill', v, x, y);
		}
	}
	for (let i = 0; i < 46; i++) {
		const x = 14 + i * 25 + Math.floor(hash(i, 0, 86) * 16);
		if (hash(i, 1, 86) < 0.3) continue;
		tree(
			pal,
			l,
			x,
			Math.round(midTop(x)) + 2,
			13 + hash(i, 2, 86) * 11,
			300 + i,
			{ rim: 0.8, dark: 0.82 },
		);
	}
	const farm = (fx: number): [number, number] => {
		const g = Math.round(midTop(fx + 10)) + 2;
		const wall = (x: number, y: number, w: number, h: number) => {
			for (let j = 0; j < h; j++)
				for (let i = 0; i < w; i++)
					l.set(
						x + i,
						y + j,
						pick(
							pal,
							'wall',
							0.2 + (i > w - 3 ? 0.45 : 0) + 0.12 * (j / h),
							x + i,
							y + j,
						),
					);
		};
		wall(fx, g - 12, 20, 12);
		for (let j = 0; j < 7; j++)
			for (let i = 0; i < 22 - 2 * (6 - j); i++)
				l.set(
					fx - 1 + (6 - j) + i,
					g - 19 + j,
					pick(
						pal,
						'wall',
						0.05 + (i > 18 - 2 * (6 - j) ? 0.5 : 0),
						fx + i,
						g - 19 + j,
					),
				);
		wall(fx + 26, g - 9, 13, 9);
		for (let j = 0; j < 5; j++)
			for (let i = 0; i < 15 - 2 * (4 - j); i++)
				l.set(
					fx + 25 + (4 - j) + i,
					g - 14 + j,
					pick(
						pal,
						'wall',
						0.05 + (i > 11 - 2 * (4 - j) ? 0.5 : 0),
						fx + i,
						g - 14 + j,
					),
				);
		l.rect(fx + 35, g - 17, 2, 5, wallRamp.a + 1);
		l.rect(fx + 28, g - 6, 2, 3, win.a + 4);
		l.rect(fx + 34, g - 6, 2, 3, win.a + 2);
		l.set(fx + 8, g - 8, win.a + 3);
		for (let j = 0; j < 21; j++)
			for (let i = 0; i < 6; i++)
				l.set(
					fx - 9 + i,
					g - 21 + j,
					pick(pal, 'wall', 0.12 + (i > 3 ? 0.5 : 0), fx + i, g + j),
				);
		l.rect(fx - 8, g - 23, 4, 2, wallRamp.a + 2);
		return [fx + 36, g - 18];
	};
	return { layer: l, chimneys: [farm(318), farm(905)] };
}

const meadowTop = (x: number) =>
	292 + 5 * fbm(x / 110, 0, 91, 3) + 2 * vnoise(x / 21, 0, 92);
const trackY = (x: number) =>
	314 + 5 * Math.sin(x / 150 + 1) + 2 * vnoise(x / 60, 0, 93);

function paintNear(pal: Palette): Canvas {
	const l = makeLayer(NEAR_W, H);
	const wood = rampOf(pal, 'wood');
	for (let x = 0; x < NEAR_W; x++) {
		const top = meadowTop(x);
		for (let y = Math.round(top); y < H; y++) {
			const d = (y - top) / (H - top);
			const v =
				0.4 -
				0.3 * d ** 0.7 +
				0.1 * (fbm(x / 60, y / 22, 94, 3) - 0.5) +
				0.05 * (hash(x, y, 95) - 0.5);
			l.px[y * NEAR_W + x] = pick(pal, 'grass', v, x, y);
		}
		const ty = trackY(x);
		for (let j = -4; j <= 4; j++) {
			const y = Math.round(ty + j);
			const rut = Math.abs(Math.abs(j) - 2.4) < 0.9;
			if (hash(x, y, 96) < (Math.abs(j) === 4 ? 0.45 : 0.92))
				l.set(
					x,
					y,
					pick(
						pal,
						'road',
						(rut ? 0.2 : 0.56) +
							0.2 * (hash(x >> 1, y, 97) - 0.5) +
							0.2 * gauss((x % 420) - 210, 60),
						x,
						y,
					),
				);
		}
	}
	for (let i = 0; i < 64000; i++) {
		const x = Math.floor(hash(i, 0, 101) * NEAR_W);
		const top = meadowTop(x);
		const y = Math.round(top + hash(i, 1, 101) ** 1.5 * (H - top));
		if (Math.abs(y - trackY(x)) < 4) continue;
		const d = (y - top) / (H - top);
		const tall = 2 + Math.floor(hash(i, 2, 101) * (3 + d * 9));
		const lean = hash(i, 3, 101) < 0.5 ? -1 : 1;
		const base = 0.4 - 0.3 * d ** 0.7;
		for (let j = 0; j < tall; j++)
			l.set(
				x + (j > tall * 0.6 ? lean : 0),
				y - j,
				pick(
					pal,
					'grass',
					base + 0.03 + 0.16 * (j / tall) + 0.05 * hash(i, 4, 101),
					x,
					y - j,
				),
			);
	}
	for (let x = 0; x < NEAR_W; x++) {
		const top = Math.round(meadowTop(x));
		const up = Math.floor(hash(x, 0, 102) ** 2 * 6);
		for (let j = 1; j <= up; j++)
			l.set(
				x,
				top - j,
				pick(
					pal,
					'grass',
					0.38 + 0.12 * (j / up) + (j === up ? 0.16 : 0),
					x,
					top - j,
				),
			);
	}
	const petals = [
		pal.slot.petal_r3 ?? NONE,
		pal.slot.petal_b8 ?? NONE,
		pal.slot.petal_a3 ?? NONE,
		pal.slot.petal_r2 ?? NONE,
		pal.slot.petal_b6 ?? NONE,
		pal.slot.petal_b2 ?? NONE,
	];
	for (let i = 0; i < 1000; i++) {
		const x = Math.floor(hash(i, 0, 103) * NEAR_W);
		const top = meadowTop(x);
		const y = Math.round(top + 3 + hash(i, 1, 103) * (H - top - 4));
		if (Math.abs(y - trackY(x)) < 5) continue;
		const clump = fbm(x / 45, y / 14, 104, 2);
		if (clump < 0.5) continue;
		const c = petals[Math.floor(hash(i, 2, 103) * petals.length)] ?? NONE;
		l.set(x, y, c);
		if ((y - top) / (H - top) > 0.5 && hash(i, 3, 103) < 0.35)
			l.set(x, y - 1, c);
	}
	const trees: [number, number, number][] = [
		[6, 92, 7],
		[612, 78, 11],
		[1004, 96, 19],
		[1392, 74, 23],
		[1790, 90, 31],
	];
	for (const [tx, tall, seed] of trees)
		tree(pal, l, tx, Math.round(meadowTop(tx)) + 5, tall, seed);
	for (let x = 640; x < 980; x += 1) {
		const y = Math.round(trackY(x)) - 8;
		if (x % 14 === 0)
			for (let j = -3; j < 8; j++)
				l.set(x, y + j, pick(pal, 'wood', j < -1 ? 0.6 : 0.22, x, y + j));
		if (x % 14 !== 0) {
			l.set(x, y, wood.a + 3);
			l.set(x, y + 4, wood.a + 2);
		}
	}
	return l;
}

function paintLine(pal: Palette): Canvas {
	const l = makeLayer(NEAR_W, H);
	const wood = rampOf(pal, 'wood');
	const wallRamp = rampOf(pal, 'wall');
	const dark = wood.a;
	const count = fieldsMeta.poles.count;
	for (let i = 0; i < count - 1; i++) {
		const a = poleX(fieldsMeta, i);
		const b = poleX(fieldsMeta, i + 1);
		for (let x = a; x <= b; x++) {
			const wires: [number, number, number][] = [
				[-13, -3, 12],
				[-6, -3, 13.5],
				[6, -3, 11],
				[13, -3, 12.5],
			];
			wires.forEach(([dx, dy, s], k) => {
				if (x + dx >= a + dx && x <= b)
					l.set(x + dx, sag(a, b, ARM_Y + dy, s, x), k < 2 ? dark + 2 : dark);
			});
			l.set(x - 9, sag(a, b, ARM_Y + 11, 15, x), dark);
			l.set(x + 9, sag(a, b, ARM_Y + 11, 14, x), dark + 1);
		}
	}
	for (let i = 0; i < count; i++) {
		const x = poleX(fieldsMeta, i);
		const foot = Math.round(meadowTop(x)) + 14;
		for (let y = POLE_TOP; y <= foot; y++) {
			l.set(x - 2, y, dark);
			l.set(x - 1, y, pick(pal, 'wood', 0.2 + 0.1 * hash(x, y, 111), x, y));
			l.set(x, y, pick(pal, 'wood', 0.34 + 0.12 * hash(x, y >> 1, 112), x, y));
			l.set(
				x + 1,
				y,
				pick(
					pal,
					'wood',
					y < POLE_TOP + 70 ? 0.86 - (y - POLE_TOP) * 0.004 : 0.5,
					x,
					y,
				),
			);
		}
		l.rect(x - 10, POLE_TOP - 1, 21, 2, dark + 1);
		l.rect(x - 10, POLE_TOP - 1, 21, 1, wood.a + 5);
		l.rect(x + 9, POLE_TOP - 1, 2, 2, wood.a + 8);
		l.line(x - 7, POLE_TOP + 1, x - 2, POLE_TOP + 5, dark + 1);
		l.line(x + 7, POLE_TOP + 1, x + 2, POLE_TOP + 5, dark + 2);
		const arm = (y: number, half: number) => {
			l.rect(x - half, y, half * 2 + 1, 3, dark);
			l.rect(x - half, y, half * 2 + 1, 1, wood.a + 5);
			l.rect(x + half - 1, y, 2, 3, wood.a + 7);
		};
		arm(ARM_Y, 15);
		arm(ARM_Y + 13, 11);
		l.line(x - 10, ARM_Y + 3, x - 2, ARM_Y + 10, dark + 1);
		l.line(x + 10, ARM_Y + 3, x + 2, ARM_Y + 10, dark + 3);
		for (const dx of [-13, -6, 6, 13]) {
			l.rect(x + dx, ARM_Y - 3, 2, 3, wallRamp.a + 5);
			l.set(x + dx, ARM_Y - 3, wallRamp.a + 7);
			l.set(x + dx + 1, ARM_Y - 4, wallRamp.a + 7);
		}
		if (i % 3 === 1) {
			l.rect(x - 8, ARM_Y + 18, 5, 10, wallRamp.a + 2);
			l.rect(x - 8, ARM_Y + 18, 5, 1, wallRamp.a + 6);
			l.rect(x - 4, ARM_Y + 19, 1, 9, wallRamp.a + 5);
		}
		l.rect(x + 14, ARM_Y + 3, 1, 3, dark);
		l.rect(x + 12, ARM_Y + 6, 5, 1, dark);
		l.rect(x + 11, ARM_Y + 7, 7, 8, dark);
		l.rect(x + 13, ARM_Y + 15, 3, 1, dark);
		l.rect(x + 12, ARM_Y + 8, 5, 6, wallRamp.a + 1);
	}
	return l;
}

function paintFront(pal: Palette): Canvas {
	const l = makeLayer(FRONT_W, FRONT_H);
	const grass = rampOf(pal, 'grass');
	const edge = (x: number) =>
		20 + 8 * fbm(x / 70, 0, 121, 3) - 9 * gauss((x % 610) - 300, 70);
	for (let x = 0; x < FRONT_W; x++)
		for (let y = Math.round(edge(x)); y < FRONT_H; y++)
			l.px[y * FRONT_W + x] = pick(
				pal,
				'grass',
				0.1 + 0.05 * hash(x, y, 122),
				x,
				y,
			);
	for (let i = 0; i < 5200; i++) {
		const x = Math.floor(hash(i, 0, 123) * FRONT_W);
		const y0 = Math.round(edge(x)) + Math.floor(hash(i, 1, 123) * 12);
		const tall = 5 + Math.floor(hash(i, 2, 123) ** 2 * 26);
		const bend = (hash(i, 3, 123) - 0.5) * 0.7;
		for (let j = 0; j < tall; j++)
			l.set(
				x + Math.round(bend * j * j * 0.06),
				y0 - j,
				pick(pal, 'grass', 0.07 + 0.2 * (j / tall) ** 2, x, y0 - j),
			);
		if (hash(i, 4, 123) < 0.05) {
			const hx = x + Math.round(bend * tall * tall * 0.06);
			const hy = y0 - tall;
			for (let j = 0; j < 5; j++) {
				l.set(hx, hy - j, grass.a + 9);
				l.set(hx + (j % 2 ? 1 : -1), hy - j, grass.a + 7);
			}
		}
		if (hash(i, 5, 123) < 0.014) {
			const hx = x + Math.round(bend * tall * tall * 0.06);
			const hy = y0 - tall;
			const c =
				[
					pal.slot.petal_r3 ?? NONE,
					pal.slot.petal_b8 ?? NONE,
					pal.slot.petal_a3 ?? NONE,
				][i % 3] ?? NONE;
			l.set(hx - 1, hy, c);
			l.set(hx + 1, hy, c);
			l.set(hx, hy - 1, c);
			l.set(hx, hy + 1, c);
			l.set(hx, hy, pal.slot.petal_a3 ?? NONE);
		}
	}
	return l;
}

export interface Painted {
	layers: Record<LayerName, Layer>;
	chimneys: [number, number][];
	ground: number[];
}

export function paintFields(pal: Palette): Painted {
	const mid = paintMid(pal);
	return {
		layers: {
			sky: paintSky(pal),
			clouds: paintClouds(pal),
			far: paintFar(pal),
			mid: mid.layer,
			near: paintNear(pal),
			line: paintLine(pal),
			front: paintFront(pal),
		},
		chimneys: mid.chimneys,
		ground: Array.from(
			{ length: fieldsMeta.poles.count },
			(_, i) => Math.round(meadowTop(poleX(fieldsMeta, i))) + 16,
		),
	};
}
