// Throwaway concept, second pass. Not product code.
// One place ("the fields at dusk") painted as indexed pixels with up to 255 colours, in layers.
// Plain script: runs in a browser tag and in Node. Attaches globalThis.Wire.
(function (root) {
	'use strict';

	// ---------- colour ----------
	const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
	const gam = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
	function toLab(rgb) {
		const r = lin(rgb[0] / 255), g = lin(rgb[1] / 255), b = lin(rgb[2] / 255);
		const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
		const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
		const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
		return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
	}
	function fromLab(lab) {
		const l = (lab[0] + 0.3963377774 * lab[1] + 0.2158037573 * lab[2]) ** 3;
		const m = (lab[0] - 0.1055613458 * lab[1] - 0.0638541728 * lab[2]) ** 3;
		const s = (lab[0] - 0.0894841775 * lab[1] - 1.291485548 * lab[2]) ** 3;
		const c = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
		return c.map((v) => Math.max(0, Math.min(255, Math.round(gam(Math.max(0, Math.min(1, v))) * 255))));
	}
	const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
	const mixLab = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

	const PAL = []; // [r,g,b]
	const SLOT = {}; // name -> index
	const RAMP = {}; // name -> {a, n}
	const RAMP_OF = []; // index -> ramp name or undefined
	function slot(name, h) {
		SLOT[name] = PAL.length;
		PAL.push(hex(h));
	}
	function ramp(name, n, stops) {
		RAMP[name] = { a: PAL.length, n };
		const labs = stops.map(([p, h]) => [p, toLab(hex(h))]);
		for (let i = 0; i < n; i++) {
			const t = n === 1 ? 0 : i / (n - 1);
			let k = 0;
			while (k < labs.length - 2 && t > labs[k + 1][0]) k++;
			const [p0, c0] = labs[k], [p1, c1] = labs[k + 1];
			RAMP_OF[PAL.length] = name;
			PAL.push(fromLab(mixLab(c0, c1, Math.max(0, Math.min(1, (t - p0) / (p1 - p0))))));
		}
	}
	// The game's own 20 colours come first, with the names the game already uses.
	const GAME = { k0: '#09100d', k1: '#141e1b', k2: '#5d6b65', k3: '#8b998d', k4: '#cbccbd', k5: '#f4f0e3', b1: '#9675cb', b2: '#8d82ff', b3: '#61a6e3', b4: '#62c4ef', b5: '#0be6dd', b6: '#a9e895', b7: '#ffe347', b8: '#fef3e7', r1: '#a82e57', r2: '#f26a90', r3: '#febdc6', a1: '#935a11', a2: '#f5a420', a3: '#fdd990' };
	for (const k of Object.keys(GAME)) slot(k, GAME[k]);
	const LEVELS = ['b1', 'b2', 'b3', 'b4', 'b5', 'b6', 'b7', 'b8'];

	ramp('sky', 44, [[0, '#04060d'], [0.13, '#080d20'], [0.28, '#12153a'], [0.42, '#231c55'], [0.55, '#40266e'], [0.66, '#6b307c'], [0.76, '#9d3d7b'], [0.845, '#cc5169'], [0.905, '#ec7448'], [0.95, '#f89d42'], [0.98, '#fcc458'], [1, '#ffeaa0']]);
	ramp('cloud', 16, [[0, '#171537'], [0.18, '#2a2156'], [0.36, '#4b2c70'], [0.52, '#7a387b'], [0.66, '#ac4577'], [0.78, '#d85c64'], [0.88, '#f48548'], [0.95, '#fdb54e'], [1, '#fff0b4']]);
	ramp('far', 12, [[0, '#2c2259'], [0.35, '#45306f'], [0.7, '#6a4184'], [1, '#a4608f']]);
	ramp('ridge', 12, [[0, '#141338'], [0.4, '#231c4e'], [0.75, '#392961'], [1, '#5c3976']]);
	ramp('city', 8, [[0, '#110f30'], [0.6, '#221b4b'], [1, '#3b2a63']]);
	ramp('hill', 14, [[0, '#090b1f'], [0.3, '#11112e'], [0.6, '#1d1a44'], [0.82, '#33275e'], [1, '#5b3d78']]);
	ramp('grass', 18, [[0, '#04080b'], [0.16, '#081012'], [0.3, '#0c1a18'], [0.42, '#12261f'], [0.54, '#1b3527'], [0.64, '#28462f'], [0.73, '#3a5a38'], [0.81, '#567043'], [0.88, '#7d8a50'], [0.94, '#b0a565'], [1, '#e8cf8e']]);
	ramp('leaf', 14, [[0, '#05090d'], [0.25, '#0a1516'], [0.45, '#112420'], [0.6, '#1c372b'], [0.72, '#2c4c36'], [0.82, '#5b5a3c'], [0.91, '#a9683c'], [1, '#f0a04c']]);
	ramp('wood', 10, [[0, '#07070c'], [0.3, '#120f17'], [0.55, '#231920'], [0.75, '#44282a'], [0.9, '#8e4a34'], [1, '#e98846']]);
	ramp('wall', 8, [[0, '#0b0c1d'], [0.5, '#1c1a3a'], [1, '#4d365c']]);
	ramp('road', 8, [[0, '#0b0d16'], [0.4, '#181a28'], [0.75, '#2d2a3d'], [1, '#5a445a']]);
	ramp('win', 6, [[0, '#f0803c'], [0.5, '#ffc060'], [1, '#fff0b8']]);
	ramp('smoke', 6, [[0, '#3a2c62'], [1, '#8a5c8c']]);
	for (const k of ['r3', 'b8', 'a3', 'r2', 'b6', 'b2']) { SLOT['petal_' + k] = PAL.length; RAMP_OF[PAL.length] = 'petal'; PAL.push(hex(GAME[k])); }
	RAMP.petal = { a: SLOT.petal_r3, n: 6 };
	// Entries the runtime changes from frame to frame (colour cycling).
	ramp('star', 6, [[0, '#59609c'], [0.5, '#c8d0f0'], [1, '#fffbe8']]);
	ramp('shim', 8, [[0, '#f07a44'], [0.5, '#ffd070'], [1, '#fff6c8']]);
	ramp('fly', 4, [[0, '#3c5a2c'], [0.6, '#b9e05c'], [1, '#f8ffa8']]);
	// Lantern glow: for each of the eight level colours, a pale core and a dim halo.
	for (let i = 0; i < 8; i++) {
		const c = toLab(hex(GAME[LEVELS[i]]));
		SLOT['core' + i] = PAL.length;
		PAL.push(fromLab(mixLab(c, toLab([255, 252, 240]), 0.62)));
		SLOT['halo' + i] = PAL.length;
		PAL.push(fromLab(mixLab(c, toLab(hex('#2a1f5c')), 0.5)));
	}
	if (PAL.length > 255) throw new Error('palette too large: ' + PAL.length);
	const NONE = 255;

	// ---------- helpers ----------
	const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
	const bayer = (x, y) => (BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16;
	const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
	const gauss = (d, s) => Math.exp(-((d / s) ** 2));
	function hash(x, y, s) {
		let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 1274126177);
		h = Math.imul(h ^ (h >>> 13), 1274126177);
		return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
	}
	function vnoise(x, y, s) {
		const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
		const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
		const a = hash(xi, yi, s), b = hash(xi + 1, yi, s), c = hash(xi, yi + 1, s), d = hash(xi + 1, yi + 1, s);
		return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
	}
	function fbm(x, y, s, oct) {
		let amp = 0.5, f = 1, sum = 0, norm = 0;
		for (let i = 0; i < oct; i++) {
			sum += amp * vnoise(x * f, y * f, s + i * 17);
			norm += amp;
			amp *= 0.5;
			f *= 2.03;
		}
		return sum / norm;
	}
	// A colour from a ramp at position v (0..1), dithered between neighbours.
	function pick(name, v, x, y) {
		const r = RAMP[name];
		const p = clamp(v, 0, 1) * (r.n - 1);
		const i = Math.floor(p);
		return r.a + Math.min(r.n - 1, p - i > bayer(x, y) ? i + 1 : i);
	}
	// Move a colour up or down its own ramp (used for lamp light and for reflections).
	function shift(idx, by) {
		const name = RAMP_OF[idx];
		if (!name) return idx;
		const r = RAMP[name];
		return clamp(idx + by, r.a, r.a + r.n - 1);
	}
	function layer(w, h) {
		const px = new Uint8Array(w * h).fill(NONE);
		return {
			w, h, px,
			set(x, y, i) { x = Math.round(x); y = Math.round(y); if (x >= 0 && y >= 0 && x < w && y < h) px[y * w + x] = i; },
			get(x, y) { return x >= 0 && y >= 0 && x < w && y < h ? px[y * w + x] : NONE; },
			rect(x, y, a, b, i) { for (let j = 0; j < b; j++) for (let k = 0; k < a; k++) this.set(x + k, y + j, i); },
			line(x0, y0, x1, y1, i) { const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1); for (let k = 0; k <= n; k++) this.set(x0 + ((x1 - x0) * k) / n, y0 + ((y1 - y0) * k) / n, i); },
		};
	}

	// ---------- measurements ----------
	const H = 422; // tall enough for a phone held upright
	const SHORE = 242; // where the far shore of the lake meets the water
	const BACK_W = 720; // sky, clouds and far land
	const SUN = 430; // where the sun went down, in backdrop pixels
	const POLE_X = (i) => 130 + 120 * i;
	const POLE_COUNT = 14;
	const POLE_TOP = 176;
	const ARM_Y = 184;
	const NEAR_W = 2200;
	const MID_W = 1160;
	const FRONT_W = 3300;
	const FRONT_H = 46;

	// ---------- sky ----------
	function skyValue(x, y) {
		const t = clamp(y / SHORE, 0, 1);
		const glow = gauss(x - SUN, 170);
		const ang = Math.atan2(SHORE + 26 - y, x - SUN);
		const ray = vnoise(ang * 11, 0, 8) > 0.56 ? gauss(Math.hypot(x - SUN, SHORE + 26 - y), 250) * t : 0;
		return t ** 1.22 + 0.105 * glow * t * t + 0.045 * (fbm(x / 170, y / 55, 7, 3) - 0.5) * (0.35 + t) - 0.012 + 0.03 * ray;
	}
	function paintSky() {
		const l = layer(BACK_W, H);
		for (let y = 0; y < H; y++) for (let x = 0; x < BACK_W; x++) l.px[y * BACK_W + x] = pick('sky', skyValue(x, Math.min(y, SHORE)), x, y);
		// Stars where it is dark enough, thicker along a faint band.
		const st = RAMP.star;
		for (let y = 0; y < 205; y++)
			for (let x = 0; x < BACK_W; x++) {
				const v = skyValue(x, y);
				if (v > 0.5) continue;
				const band = gauss((y - 20) - (x - 200) * 0.22, 26);
				const chance = (0.0032 + 0.012 * band) * (1 - v / 0.5);
				const hsh = hash(x, y, 3);
				if (hsh < chance) l.px[y * BACK_W + x] = st.a + Math.floor(hash(x, y, 4) * st.n);
				if (hsh < chance * 0.07 && y > 3) {
					for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) l.set(x + dx, y + dy, st.a + 1);
					l.px[y * BACK_W + x] = st.a + st.n - 1;
				}
			}
		// A young moon, drawn by hand: lit from below and to the left, where the sun went down.
		const moon = ['..XXX....', '.XXX.....', 'XXX......', 'XXX......', 'XXX......', 'XXXX.....', '.XXXX...X', '..XXXXXXX', '...XXXXX.'];
		const mx = SUN + 58, my = 72;
		for (let y = -5; y <= 13; y++) for (let x = -4; x <= 12; x++) if ((x - 4.5) ** 2 + (y - 4) ** 2 <= 30) l.set(mx + x, my + y, shift(l.get(mx + x, my + y), 1));
		moon.forEach((row, j) => [...row].forEach((c, i) => c === 'X' && l.set(mx + i, my + j, i === 0 || j === 8 ? SLOT.k4 : SLOT.b8)));
		return l;
	}

	// ---------- clouds ----------
	function paintClouds() {
		const w = BACK_W + 80;
		const l = layer(w, SHORE + 2);
		const edge = (y) => 0.565 - 0.15 * gauss(y - 180, 46) - 0.05 * gauss(y - 124, 28) + 0.3 * clamp((y - SHORE + 16) / 16, 0, 1) + 0.4 * clamp((96 - y) / 30, 0, 1);
		const dens = (x, y) => fbm(x / 118, y / 25, 21, 5);
		for (let y = 60; y <= SHORE; y++)
			for (let x = 0; x < w; x++) {
				const d = dens(x, y);
				const th = edge(y);
				if (d <= th) {
					continue;
				}
				const depth = clamp((d - th) / 0.16, 0, 1);
				const below = clamp((edge(y + 4) - dens(x, y + 4)) * 9 + 0.25, 0, 1); // 1 near the underside
				const above = clamp((edge(y - 3) - dens(x, y - 3)) * 9, 0, 1); // 1 near the top
				const near = gauss(x - SUN, 250);
				const low = clamp((y - 120) / 110, 0, 1);
				const v = 0.16 + 0.1 * low + below * (0.34 + 0.42 * near) * (0.45 + 0.55 * low) + 0.16 * near * low - 0.13 * above + 0.07 * (vnoise(x / 9, y / 5, 5) - 0.5) + 0.05 * (1 - depth);
				l.px[y * w + x] = pick('cloud', v, x, y);
			}
		return l;
	}

	// ---------- far land: two mountain ranges, a town, a lake ----------
	const FAR_W = BACK_W + 80;
	const rangeA = (x) => SHORE - 3 - (36 * fbm(x / 150, 0, 31, 3) + 26 * (1 - Math.abs(2 * vnoise(x / 74, 0, 32) - 1)) + 5 * vnoise(x / 17, 0, 34) + 18 * gauss(x - 590, 80)) * (1 - 0.86 * gauss(x - SUN, 78));
	const rangeB = (x) => SHORE - 1 - (15 * fbm(x / 95, 0, 36, 3) + 7 * vnoise(x / 26, 0, 37) + 10 * gauss(x - 650, 70) + 9 * gauss(x - 280, 60)) * (1 - 0.93 * gauss(x - SUN, 100));
	function paintFar() {
		const l = layer(FAR_W, H);
		for (let x = 0; x < FAR_W; x++) {
			const top = rangeA(x);
			const dir = x < SUN ? 1 : -1;
			const facing = clamp((rangeA(x + dir * 7) - top) / 7, -1, 1); // positive when the ground falls toward the sun
			for (let y = Math.round(top); y <= SHORE; y++) {
				const down = (y - top) / (SHORE - top + 1);
				const streak = vnoise(x / 3 + (y - top) * 0.35 * dir, (y - top) / 15, 41) - 0.5;
				const v = 0.26 + 0.42 * down + 0.3 * Math.max(0, facing) * (1 - down * 0.5) - 0.16 * Math.max(0, -facing) + 0.1 * streak * (1 - down) + 0.16 * gauss(x - SUN, 150);
				l.px[y * FAR_W + x] = pick('far', v, x, y);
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
				const v = 0.3 + 0.3 * down + 0.24 * Math.max(0, facing) + rim + 0.16 * trees + 0.1 * gauss(x - SUN, 130);
				l.px[y * FAR_W + x] = pick('ridge', v, x, y);
			}
		}
		// The town on the far shore.
		let x = 70;
		while (x < 262) {
			const big = hash(x, 0, 51) < 0.24;
			const w = big ? 6 + Math.floor(hash(x, 1, 51) * 6) : 4 + Math.floor(hash(x, 2, 51) * 8);
			const h = big ? 26 + Math.floor(hash(x, 3, 51) * 22) : 6 + Math.floor(hash(x, 4, 51) * 15);
			for (let j = 0; j <= h; j++)
				for (let i = 0; i < w; i++) {
					const yy = SHORE - h + j;
					const v = 0.1 + 0.55 * (j / h) + (i === w - 1 ? 0.3 : 0) + (j === 0 ? 0.2 : 0);
					l.set(x + i, yy, pick('city', v, x + i, yy));
				}
			if (big) {
				const cut = 2 + Math.floor(hash(x, 5, 51) * 2);
				l.rect(x + 1, SHORE - h - cut, w - 2, cut, RAMP.city.a + 2);
				l.line(x + (w >> 1), SHORE - h - cut - 7, x + (w >> 1), SHORE - h - cut, RAMP.city.a + 3);
				l.set(x + (w >> 1), SHORE - h - cut - 8, SLOT.r2);
			}
			for (let wy = SHORE - h + 2; wy < SHORE - 1; wy += 3)
				for (let wx = x + 1; wx < x + w - 1; wx += 2) {
					const r = hash(wx, wy, 52);
					if (r < 0.26) l.set(wx, wy, RAMP.win.a + Math.floor(hash(wx, wy, 53) * RAMP.win.n));
				}
			x += w + Math.floor(hash(x, 6, 51) * 3);
		}
		// The lake mirrors what stands above it, squeezed and broken into ripples.
		for (let y = SHORE + 1; y < SHORE + 48; y++) {
			const d = y - SHORE;
			for (let xx = 0; xx < FAR_W; xx++) {
				const wob = Math.sin(y * 2.3 + vnoise(xx / 31, y / 3, 61) * 7) * (0.5 + d * 0.16);
				const sx = Math.round(xx + wob + (d % 2 ? 0.6 : -0.6));
				const sy = Math.round(SHORE - d * 1.75);
				const src = l.get(sx, sy);
				let out;
				if (src !== NONE && sy <= SHORE) out = RAMP_OF[src] === 'win' ? (hash(sx, y, 62) < 0.6 ? src : shift(pick('sky', skyValue(Math.min(sx, BACK_W - 1), sy), xx, y), -3)) : shift(src, -1);
				else out = pick('sky', skyValue(clamp(sx, 0, BACK_W - 1), Math.max(0, sy)) * 0.93 - 0.035 - 0.004 * d, xx, y);
				if (vnoise(xx / 13, y * 1.7, 63) > 0.74 - 0.004 * d) out = shift(out, -2);
				l.px[y * FAR_W + xx] = out;
			}
		}
		for (let y = SHORE - 4; y <= SHORE + 2; y++) for (let x = 0; x < FAR_W; x++) if (bayer(x, y) < 0.5 - 0.11 * Math.abs(y - SHORE + 1) && l.px[y * FAR_W + x] !== NONE && RAMP_OF[l.px[y * FAR_W + x]] !== 'win') l.px[y * FAR_W + x] = shift(l.px[y * FAR_W + x], 2);
		return l;
	}

	// ---------- trees ----------
	function tree(l, cx, base, tall, seed, opts) {
		const o = opts || {};
		const cy = base - tall * 0.66;
		const blobs = [];
		const n = 9 + Math.floor(hash(seed, 1, 71) * 6);
		for (let i = 0; i < n; i++) {
			const a = hash(seed, i, 72) * Math.PI * 2, rr = Math.sqrt(hash(seed, i, 73));
			blobs.push([cx + Math.cos(a) * rr * tall * 0.3, cy + Math.sin(a) * rr * tall * 0.24, tall * (0.12 + 0.11 * hash(seed, i, 74))]);
		}
		// Trunk and two boughs.
		const trunkTop = cy + tall * 0.1;
		for (let y = Math.round(trunkTop); y <= base; y++) {
			const t = (y - trunkTop) / (base - trunkTop);
			const half = 0.8 + t * tall * 0.035 + (t > 0.9 ? (t - 0.9) * tall * 0.3 : 0);
			const lean = Math.sin(t * 2 + seed) * tall * 0.012;
			for (let x = Math.floor(cx + lean - half); x <= Math.ceil(cx + lean + half); x++) {
				const side = (x - (cx + lean)) / (half + 0.01);
				l.set(x, y, pick('wood', 0.16 + (side > 0.45 ? 0.5 : 0) + 0.1 * hash(x, y, 75), x, y));
			}
		}
		l.line(cx, trunkTop + tall * 0.12, cx - tall * 0.17, cy + tall * 0.02, RAMP.wood.a + 1);
		l.line(cx, trunkTop + tall * 0.06, cx + tall * 0.19, cy - tall * 0.02, RAMP.wood.a + 1);
		const lx = 0.86, ly = 0.5; // the light is low and to the right
		const x0 = Math.floor(cx - tall * 0.56), x1 = Math.ceil(cx + tall * 0.56), y0 = Math.floor(cy - tall * 0.5), y1 = Math.ceil(cy + tall * 0.42);
		for (let y = y0; y <= y1; y++)
			for (let x = x0; x <= x1; x++) {
				let best = -1, bx = 0, by = 0, br = 1;
				for (const [px, py, pr] of blobs) {
					const m = 1 - Math.hypot(x - px, (y - py) * 1.15) / pr;
					if (m > best) { best = m; bx = px; by = py; br = pr; }
				}
				if (best < 0.05 + 0.26 * hash(x, y, 76 + seed)) continue;
				if (best < 0.5 && hash(x >> 1, y >> 1, 77 + seed) < 0.1) continue; // gaps where the sky shows through
				const nx = (x - bx) / br, ny = (y - by) / br;
				const light = nx * lx + ny * ly;
				const whole = ((x - cx) / (tall * 0.5)) * lx + ((y - cy) / (tall * 0.4)) * ly;
				let v = 0.2 + 0.22 * Math.max(0, light) + 0.2 * Math.max(0, whole) + 0.16 * (hash(x, y, 78) - 0.5) + 0.1 * (vnoise(x / 2.5, y / 2.5, 79) - 0.5);
				if (best < 0.36 && light > 0.12) v += (0.3 + 0.2 * light) * (o.rim == null ? 1 : o.rim);
				if (o.dark) v *= o.dark;
				l.set(x, y, pick('leaf', v, x, y));
			}
	}

	// ---------- middle distance: rolling fields, a farm ----------
	const midTop = (x) => 274 - 11 * fbm(x / 130, 0, 81, 3) - 5 * vnoise(x / 34, 0, 82) + 8 * gauss(x - 470, 130) - 5 * gauss(x - 860, 150);
	function paintMid() {
		const l = layer(MID_W, H);
		for (let x = 0; x < MID_W; x++) {
			const top = midTop(x);
			for (let y = Math.round(top); y < 316; y++) {
				const d = y - top;
				const rim = d < 1.5 ? 0.5 : d < 3 ? 0.16 : 0;
				const rows = (d * 1.3 + x * 0.21 + 3 * vnoise(x / 40, y / 9, 83)) % 6 < 1 ? 0.09 : 0;
				const patch = fbm(x / 70, y / 16, 84, 3) > 0.55 ? 0.1 : 0;
				const strip = Math.floor((x + d * 2.2 + 30 * vnoise(x / 90, 0, 87)) / 34) % 3 === 0 ? 0.1 : 0;
				const mist = 0.55 * gauss(y - 287, 5.5) * (0.3 + 1.1 * fbm(x / 60, y / 5, 88, 3));
				const v = 0.5 - 0.014 * d + rim * (0.5 + 0.5 * gauss(x * 3.3 - 1300, 1500)) + rows + patch + strip + mist + 0.06 * (hash(x, y, 85) - 0.5);
				l.px[y * MID_W + x] = pick('hill', v, x, y);
			}
		}
		// Hedgerow trees along the crests.
		for (let i = 0; i < 46; i++) {
			const x = 14 + i * 25 + Math.floor(hash(i, 0, 86) * 16);
			if (hash(i, 1, 86) < 0.3) continue;
			tree(l, x, Math.round(midTop(x)) + 2, 13 + hash(i, 2, 86) * 11, 300 + i, { rim: 0.8, dark: 0.82 });
		}
		// The farm: a house, a barn and a silo, with two lit windows.
		const farm = (fx) => {
			const g = Math.round(midTop(fx + 10)) + 2;
			const wall = (x, y, w, h) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) l.set(x + i, y + j, pick('wall', 0.2 + (i > w - 3 ? 0.45 : 0) + 0.12 * (j / h), x + i, y + j)); };
			// barn
			wall(fx, g - 12, 20, 12);
			for (let j = 0; j < 7; j++) for (let i = 0; i < 22 - 2 * (6 - j); i++) l.set(fx - 1 + (6 - j) + i, g - 19 + j, pick('wall', 0.05 + (i > 18 - 2 * (6 - j) ? 0.5 : 0), fx + i, g - 19 + j));
			// house
			wall(fx + 26, g - 9, 13, 9);
			for (let j = 0; j < 5; j++) for (let i = 0; i < 15 - 2 * (4 - j); i++) l.set(fx + 25 + (4 - j) + i, g - 14 + j, pick('wall', 0.05 + (i > 11 - 2 * (4 - j) ? 0.5 : 0), fx + i, g - 14 + j));
			l.rect(fx + 35, g - 17, 2, 5, RAMP.wall.a + 1);
			l.rect(fx + 28, g - 6, 2, 3, RAMP.win.a + 4);
			l.rect(fx + 34, g - 6, 2, 3, RAMP.win.a + 2);
			l.set(fx + 8, g - 8, RAMP.win.a + 3);
			// silo
			for (let j = 0; j < 21; j++) for (let i = 0; i < 6; i++) l.set(fx - 9 + i, g - 21 + j, pick('wall', 0.12 + (i > 3 ? 0.5 : 0), fx + i, g + j));
			l.rect(fx - 8, g - 23, 4, 2, RAMP.wall.a + 2);
			return [fx + 36, g - 18];
		};
		l.chimneys = [farm(318), farm(905)];
		return l;
	}

	// ---------- the near ground: meadow, track, trees, poles and wires ----------
	const meadowTop = (x) => 292 + 5 * fbm(x / 110, 0, 91, 3) + 2 * vnoise(x / 21, 0, 92);
	const trackY = (x) => 314 + 5 * Math.sin(x / 150 + 1) + 2 * vnoise(x / 60, 0, 93);
	function paintNear() {
		const l = layer(NEAR_W, H);
		for (let x = 0; x < NEAR_W; x++) {
			const top = meadowTop(x);
			for (let y = Math.round(top); y < H; y++) {
				const d = (y - top) / (H - top);
				const v = 0.4 - 0.3 * d ** 0.7 + 0.1 * (fbm(x / 60, y / 22, 94, 3) - 0.5) + 0.05 * (hash(x, y, 95) - 0.5);
				l.px[y * NEAR_W + x] = pick('grass', v, x, y);
			}
			// The rutted track.
			const ty = trackY(x);
			for (let j = -4; j <= 4; j++) {
				const y = Math.round(ty + j);
				const rut = Math.abs(Math.abs(j) - 2.4) < 0.9;
				if (hash(x, y, 96) < (Math.abs(j) === 4 ? 0.45 : 0.92)) l.set(x, y, pick('road', (rut ? 0.2 : 0.56) + 0.2 * (hash(x >> 1, y, 97) - 0.5) + 0.2 * gauss((x % 420) - 210, 60), x, y));
			}
		}
		// Grass: thousands of single blades, lighter at the tip, taller toward the viewer.
		for (let i = 0; i < 64000; i++) {
			const x = Math.floor(hash(i, 0, 101) * NEAR_W);
			const top = meadowTop(x);
			const y = Math.round(top + hash(i, 1, 101) ** 1.5 * (H - top));
			if (Math.abs(y - trackY(x)) < 4) continue;
			const d = (y - top) / (H - top);
			const tall = 2 + Math.floor(hash(i, 2, 101) * (3 + d * 9));
			const lean = hash(i, 3, 101) < 0.5 ? -1 : 1;
			const base = 0.4 - 0.3 * d ** 0.7;
			for (let j = 0; j < tall; j++) l.set(x + (j > tall * 0.6 ? lean : 0), y - j, pick('grass', base + 0.03 + 0.16 * (j / tall) + 0.05 * hash(i, 4, 101), x, y - j));
		}
		// The ragged top edge of the meadow, catching the last light.
		for (let x = 0; x < NEAR_W; x++) {
			const top = Math.round(meadowTop(x));
			const up = Math.floor(hash(x, 0, 102) ** 2 * 6);
			for (let j = 1; j <= up; j++) l.set(x, top - j, pick('grass', 0.38 + 0.12 * (j / up) + (j === up ? 0.16 : 0), x, top - j));
		}
		// Wild flowers.
		const petals = [SLOT.petal_r3, SLOT.petal_b8, SLOT.petal_a3, SLOT.petal_r2, SLOT.petal_b6, SLOT.petal_b2];
		for (let i = 0; i < 1000; i++) {
			const x = Math.floor(hash(i, 0, 103) * NEAR_W);
			const top = meadowTop(x);
			const y = Math.round(top + 3 + hash(i, 1, 103) * (H - top - 4));
			if (Math.abs(y - trackY(x)) < 5) continue;
			const clump = fbm(x / 45, y / 14, 104, 2);
			if (clump < 0.5) continue;
			const c = petals[Math.floor(hash(i, 2, 103) * petals.length)];
			l.set(x, y, c);
			if ((y - top) / (H - top) > 0.5 && hash(i, 3, 103) < 0.35) l.set(x, y - 1, c);
		}
		// Trees that stand in the meadow, clear of the pole tops.
		for (const [tx, tall, seed] of [[6, 92, 7], [612, 78, 11], [1004, 96, 19], [1392, 74, 23], [1790, 90, 31]]) tree(l, tx, Math.round(meadowTop(tx)) + 5, tall, seed);
		// A post-and-rail fence along part of the track.
		for (let x = 640; x < 980; x += 1) {
			const y = Math.round(trackY(x)) - 8;
			if (x % 14 === 0) for (let j = -3; j < 8; j++) l.set(x, y + j, pick('wood', j < -1 ? 0.6 : 0.22, x, y + j));
			if (x % 14 !== 0) { l.set(x, y, RAMP.wood.a + 3); l.set(x, y + 4, RAMP.wood.a + 2); }
		}
		return l;
	}
	const sag = (xa, xb, y, s, x) => { const u = (x - xa) / (xb - xa); return y + s * 4 * u * (1 - u); };
	function paintLine() {
		// Poles and wires get their own layer so lamp light can be added under them later.
		const l = layer(NEAR_W, H);
		const dark = RAMP.wood.a;
		for (let i = 0; i < POLE_COUNT - 1; i++) {
			const a = POLE_X(i), b = POLE_X(i + 1);
			for (let x = a; x <= b; x++) {
				[[-13, -3, 12], [-6, -3, 13.5], [6, -3, 11], [13, -3, 12.5]].forEach(([dx, dy, s], k) => { if (x + dx >= a + dx && x <= b) l.set(x + dx, sag(a, b, ARM_Y + dy, s, x), k < 2 ? dark + 2 : dark); });
				l.set(x - 9, sag(a, b, ARM_Y + 11, 15, x), dark);
				l.set(x + 9, sag(a, b, ARM_Y + 11, 14, x), dark + 1);
			}
		}
		for (let i = 0; i < POLE_COUNT; i++) {
			const x = POLE_X(i);
			const foot = Math.round(meadowTop(x)) + 14;
			for (let y = POLE_TOP; y <= foot; y++) {
				l.set(x - 2, y, dark);
				l.set(x - 1, y, pick('wood', 0.2 + 0.1 * hash(x, y, 111), x, y));
				l.set(x, y, pick('wood', 0.34 + 0.12 * hash(x, y >> 1, 112), x, y));
				l.set(x + 1, y, pick('wood', y < POLE_TOP + 70 ? 0.86 - (y - POLE_TOP) * 0.004 : 0.5, x, y));
			}
			l.rect(x - 10, POLE_TOP - 1, 21, 2, dark + 1);
			l.rect(x - 10, POLE_TOP - 1, 21, 1, RAMP.wood.a + 5);
			l.rect(x + 9, POLE_TOP - 1, 2, 2, RAMP.wood.a + 8);
			l.line(x - 7, POLE_TOP + 1, x - 2, POLE_TOP + 5, dark + 1);
			l.line(x + 7, POLE_TOP + 1, x + 2, POLE_TOP + 5, dark + 2);
			const arm = (y, half) => { l.rect(x - half, y, half * 2 + 1, 3, dark); l.rect(x - half, y, half * 2 + 1, 1, RAMP.wood.a + 5); l.rect(x + half - 1, y, 2, 3, RAMP.wood.a + 7); };
			arm(ARM_Y, 15);
			arm(ARM_Y + 13, 11);
			l.line(x - 10, ARM_Y + 3, x - 2, ARM_Y + 10, dark + 1);
			l.line(x + 10, ARM_Y + 3, x + 2, ARM_Y + 10, dark + 3);
			for (const dx of [-13, -6, 6, 13]) { l.rect(x + dx, ARM_Y - 3, 2, 3, RAMP.wall.a + 5); l.set(x + dx, ARM_Y - 3, RAMP.wall.a + 7); l.set(x + dx + 1, ARM_Y - 4, RAMP.wall.a + 7); }
			if (i % 3 === 1) { l.rect(x - 8, ARM_Y + 18, 5, 10, RAMP.wall.a + 2); l.rect(x - 8, ARM_Y + 18, 5, 1, RAMP.wall.a + 6); l.rect(x - 4, ARM_Y + 19, 1, 9, RAMP.wall.a + 5); }
			// The lantern's bracket and dark frame. Its light is drawn each frame.
			l.rect(x + 14, ARM_Y + 3, 1, 3, dark);
			l.rect(x + 12, ARM_Y + 6, 5, 1, dark);
			l.rect(x + 11, ARM_Y + 7, 7, 8, dark);
			l.rect(x + 13, ARM_Y + 15, 3, 1, dark);
			l.rect(x + 12, ARM_Y + 8, 5, 6, RAMP.wall.a + 1);
		}
		return l;
	}

	// ---------- the nearest strip, pinned to the bottom of the screen ----------
	function paintFront() {
		const l = layer(FRONT_W, FRONT_H);
		const edge = (x) => 20 + 8 * fbm(x / 70, 0, 121, 3) - 9 * gauss((x % 610) - 300, 70);
		for (let x = 0; x < FRONT_W; x++) for (let y = Math.round(edge(x)); y < FRONT_H; y++) l.px[y * FRONT_W + x] = pick('grass', 0.1 + 0.05 * hash(x, y, 122), x, y);
		for (let i = 0; i < 5200; i++) {
			const x = Math.floor(hash(i, 0, 123) * FRONT_W);
			const y0 = Math.round(edge(x)) + Math.floor(hash(i, 1, 123) * 12);
			const tall = 5 + Math.floor(hash(i, 2, 123) ** 2 * 26);
			const bend = (hash(i, 3, 123) - 0.5) * 0.7;
			for (let j = 0; j < tall; j++) l.set(x + Math.round(bend * j * j * 0.06), y0 - j, pick('grass', 0.07 + 0.2 * (j / tall) ** 2, x, y0 - j));
			if (hash(i, 4, 123) < 0.05) { const hx = x + Math.round(bend * tall * tall * 0.06), hy = y0 - tall; for (let j = 0; j < 5; j++) { l.set(hx, hy - j, RAMP.grass.a + 9); l.set(hx + (j % 2 ? 1 : -1), hy - j, RAMP.grass.a + 7); } }
			if (hash(i, 5, 123) < 0.014) { const hx = x + Math.round(bend * tall * tall * 0.06), hy = y0 - tall, c = [SLOT.petal_r3, SLOT.petal_b8, SLOT.petal_a3][i % 3]; l.set(hx - 1, hy, c); l.set(hx + 1, hy, c); l.set(hx, hy - 1, c); l.set(hx, hy + 1, c); l.set(hx, hy, SLOT.petal_a3); }
		}
		return l;
	}

	const WORLD = { sky: paintSky(), clouds: paintClouds(), far: paintFar(), mid: paintMid(), near: paintNear(), line: paintLine(), front: paintFront() };

	root.Wire = { PAL, SLOT, RAMP, RAMP_OF, LEVELS, NONE, H, SHORE, SUN, BACK_W, POLE_X, POLE_COUNT, POLE_TOP, ARM_Y, FRONT_H, WORLD, bayer, clamp, gauss, hash, vnoise, fbm, pick, shift, toLab, fromLab, mixLab, meadowTop, trackY, sag };
})(typeof globalThis !== 'undefined' ? globalThis : this);
