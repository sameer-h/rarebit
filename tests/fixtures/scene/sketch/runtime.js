// Throwaway concept, second pass. Puts the painted layers together for one moment in time.
// Plain script: runs in a browser tag and in Node. Extends globalThis.Wire.
(function (root) {
	'use strict';
	const W = root.Wire;
	const { PAL, SLOT, RAMP, RAMP_OF, LEVELS, NONE, H, SHORE, SUN, WORLD, POLE_X, POLE_COUNT, POLE_TOP, ARM_Y, FRONT_H, bayer, clamp, hash, vnoise, shift } = W;

	// Where the view sits. The camera is the world x of the view's left edge.
	function frameOf(vw, vh) {
		return { vw, vh, vy: clamp(Math.round(POLE_TOP - 0.47 * vh), 0, H - vh), back: clamp(SUN - Math.round(0.7 * vw), 0, W.BACK_W - vw) };
	}

	// Colour cycling: a few palette entries change with time; no pixel is redrawn for it.
	function cycle(t) {
		const pal = PAL.map((c) => c);
		const st = RAMP.star, sh = RAMP.shim, fl = RAMP.fly, wn = RAMP.win;
		const mix = (a, b, k) => [Math.round(a[0] + (b[0] - a[0]) * k), Math.round(a[1] + (b[1] - a[1]) * k), Math.round(a[2] + (b[2] - a[2]) * k)];
		for (let i = 0; i < st.n; i++) {
			const k = 0.5 + 0.5 * Math.sin(t / (380 + i * 97) + i * 2.1);
			pal[st.a + i] = mix(PAL[st.a + Math.max(0, i - 2)], PAL[st.a + i], k);
		}
		const turn = (t / 130) % sh.n;
		for (let i = 0; i < sh.n; i++) {
			const p = (i + turn) % sh.n, a = Math.floor(p), k = p - a;
			pal[sh.a + i] = mix(PAL[sh.a + a], PAL[sh.a + ((a + 1) % sh.n)], k);
		}
		for (let i = 0; i < fl.n; i++) pal[fl.a + i] = mix(PAL[fl.a], PAL[fl.a + fl.n - 1], Math.max(0, Math.sin(t / 420 + i * 1.7)) ** 2);
		pal[wn.a] = mix(PAL[wn.a], PAL[wn.a + 3], 0.5 + 0.5 * Math.sin(t / 900));
		return pal;
	}

	function compose(f, st) {
		const { vw, vh, vy, back } = f;
		const out = new Uint8Array(vw * vh);
		const cam = st.cam;
		const paste = (l, ox, oy) => {
			for (let y = 0; y < vh; y++) {
				const ly = y + oy;
				if (ly < 0 || ly >= l.h) continue;
				const row = ly * l.w;
				for (let x = 0; x < vw; x++) {
					const lx = x + ox;
					if (lx < 0 || lx >= l.w) continue;
					const v = l.px[row + lx];
					if (v !== NONE) out[y * vw + x] = v;
				}
			}
		};
		paste(WORLD.sky, back, vy);
		paste(WORLD.clouds, back + Math.round(cam * 0.07 + st.t * 0.0016), vy);
		paste(WORLD.far, back + Math.round(cam * 0.04), vy);
		// Glitter on the water, under where the sun went down.
		const sunX = SUN - back, sh = RAMP.shim;
		for (let y = SHORE + 1 - vy; y < SHORE + 48 - vy; y++) {
			if (y < 0 || y >= vh) continue;
			const d = y + vy - SHORE;
			const half = 5 + d * 2.1;
			for (let x = Math.max(0, Math.floor(sunX - half)); x <= Math.min(vw - 1, sunX + half); x++) {
				const fall = 1 - Math.abs(x - sunX) / half;
				if (hash(x >> 1, y, 7) < 0.1 + 0.42 * fall * fall) out[y * vw + x] = sh.a + ((x * 3 + y * 5) % sh.n);
			}
		}
		paste(WORLD.mid, Math.round(cam * 0.3), vy);
		// Chimney smoke: a thin thread that wavers and thins as it rises.
		for (const [cx, cy] of WORLD.mid.chimneys)
			for (let k = 0; k < 30; k++) {
				const x = cx - Math.round(cam * 0.3) + Math.round(k * 0.4 + Math.sin((k + st.t / 260) / 3.6) * (0.6 + k * 0.05)), y = cy - vy - k;
				const fade = 1 - k / 30;
				for (let i = 0; i < 1 + (k > 12 ? 1 : 0) + (k > 28 ? 1 : 0); i++)
					if (x + i >= 0 && x + i < vw && y >= 0 && y < vh && (k < 14 || fade * 1.6 > bayer(x + i, y) + 0.1)) out[y * vw + x + i] = RAMP.smoke.a + Math.min(RAMP.smoke.n - 1, Math.floor(fade * RAMP.smoke.n));
			}
		paste(WORLD.near, Math.round(cam), vy);

		// Lamp light. A lit lantern raises nearby ground, leaves and wood up their own colour ramps.
		const lanterns = [];
		for (let i = 0; i < POLE_COUNT; i++) {
			const level = st.lamp(i);
			const x = POLE_X(i) + 14 - Math.round(cam), y = ARM_Y + 11 - vy;
			if (x < -70 || x > vw + 70) continue;
			lanterns.push({ x, y, level, pole: i });
		}
		for (const ln of lanterns) {
			if (ln.level == null) continue;
			const power = ln.power == null ? 1 : ln.power;
			const gy = Math.round(W.meadowTop(POLE_X(ln.pole))) + 16 - vy;
			for (let y = Math.max(0, ln.y - 34); y < Math.min(vh, gy + 30); y++)
				for (let x = Math.max(0, ln.x - 76); x < Math.min(vw, ln.x + 76); x++) {
					const idx = out[y * vw + x];
					const name = RAMP_OF[idx];
					if (name !== 'grass' && name !== 'leaf' && name !== 'road') continue;
					const dg = Math.hypot((x - ln.x) / 70, (y - gy) / 20);
					const da = Math.hypot((x - ln.x) / 42, (y - ln.y) / 38);
					const s = Math.max(0, 1 - dg) ** 1.4 * 7 + Math.max(0, 1 - da) ** 2 * 5;
					const add = s * st.glow(ln.pole);
					const whole = Math.floor(add);
					out[y * vw + x] = shift(idx, whole + (add - whole > bayer(x, y) ? 1 : 0));
				}
		}
		paste(WORLD.line, Math.round(cam), vy);
		for (const ln of lanterns) {
			if (ln.level == null) continue;
			const g = st.glow(ln.pole);
			const core = SLOT['core' + ln.level], halo = SLOT['halo' + ln.level], col = SLOT[LEVELS[ln.level]];
			for (let dy = -13; dy <= 13; dy++)
				for (let dx = -13; dx <= 13; dx++) {
					const x = ln.x + dx, y = ln.y + dy;
					if (x < 0 || y < 0 || x >= vw || y >= vh) continue;
					const d = Math.hypot(dx, dy * 1.05);
					const inGlass = Math.abs(dx) <= 2 && dy >= -3 && dy <= 2;
					if (inGlass) { out[y * vw + x] = Math.abs(dx) <= 1 && dy >= -2 && dy <= 1 ? core : col; continue; }
					const reach = 12.5 * g;
					if (d > reach) continue;
					const strength = (1 - d / reach) ** 1.6;
					if (strength > bayer(x, y) * 1.15) out[y * vw + x] = d < 5.5 * g && strength > 0.62 ? col : halo;
				}
			// Light running down the pole below the lantern.
			for (let j = 0; j < 34; j++) {
				const x = ln.x - 13, y = ln.y + 4 + j;
				if (x < 0 || y < 0 || x >= vw || y >= vh) continue;
				if ((1 - j / 34) * g > bayer(x, y)) out[y * vw + x] = shift(out[y * vw + x], 3);
			}
		}

		// Things that move: birds, the rabbit, sparks, fireflies.
		for (const b of st.birds || []) {
			const x = Math.round(b.x - cam), y = Math.round(b.y - vy);
			const dark = RAMP.wood.a;
			const dot = (i, j) => { if (x + i >= 0 && x + i < vw && y + j >= 0 && y + j < vh) out[(y + j) * vw + x + i] = dark; };
			if (b.fly) { const up = b.wing ? -1 : 1; dot(0, 0); dot(-1, 0); dot(1, 0); dot(-2, up); dot(2, up); dot(-3, up * 2); dot(3, up * 2); }
			else { dot(0, 0); dot(-1, 0); dot(0, -1); dot(-1, -1); dot(1, -2); dot(0, -2); dot(-2, 1); }
		}
		if (st.rabbit && root.Rabbit) root.Rabbit.draw((x, y, name) => { const sx = x - Math.round(cam), sy = y - vy; if (sx >= 0 && sy >= 0 && sx < vw && sy < vh) out[sy * vw + sx] = SLOT[name]; }, Math.round(st.rabbit.x), Math.round(st.rabbit.y), st.rabbit.pose);
		for (const s of st.sparks || []) { const x = Math.round(s.x - cam), y = Math.round(s.y - vy); if (x >= 0 && y >= 0 && x < vw && y < vh) out[y * vw + x] = s.c; }
		const fl = RAMP.fly;
		for (let k = 0; k < 60; k++) {
			const wx = hash(k, 1, 9) * W.WORLD.near.w, wy = 284 + hash(k, 2, 9) * 70;
			const x = Math.round(wx + Math.sin(st.t / 1700 + k) * 7 - cam), y = Math.round(wy + Math.cos(st.t / 1300 + k * 2) * 4 - vy);
			if (Math.sin(st.t / 420 + (k % fl.n) * 1.7) <= 0.12) continue;
			if (x >= 0 && y >= 0 && x < vw && y < vh) out[y * vw + x] = fl.a + (k % fl.n);
		}
		paste(WORLD.front, Math.round(cam * 1.6), FRONT_H - vh);
		return out;
	}

	// Colour depth, drawn as a night that lifts. Few colours, but flat shapes and almost no dither:
	//   depth 0: two blues. Sky and water are the lighter one, land and everything on it the darker.
	//   depth 1: four blues, so far things separate from near things.
	//   depth 2: sixteen colours chosen from the painting itself, so colour comes back.
	//   depth 3: the full painting.
	// Things that give light keep their own colour at every depth: lamps, windows, stars, the moon,
	// fireflies, and the white rabbit.
	const TONE4 = ['#06100f', '#0d2125', '#1a3d46', '#38707c'].map((h) => PAL.push([parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]) - 1);
	const TONE2 = ['#0a1a1d', '#1a3d46'].map((h) => PAL.push([parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]) - 1);
	if (PAL.length > 255) throw new Error('palette too large');
	const NIGHT = { sky: [0.6, 0.34], cloud: [0.56, 0.3], far: [0.3, 0.16], ridge: [0.18, 0.16], city: [0.08, 0.1], hill: [0.06, 0.3], grass: [0.03, 0.36], leaf: [0.02, 0.22], wood: [0.02, 0.2], wall: [0.05, 0.2], road: [0.1, 0.2], petal: [0.3, 0], smoke: [0.45, 0], shim: [0.8, 0] };
	function nightValue(i) {
		const name = RAMP_OF[i];
		const spec = name && NIGHT[name];
		if (!spec) return null; // a light
		const rr = RAMP[name];
		return spec[0] + spec[1] * (rr.n > 1 ? (i - rr.a) / (rr.n - 1) : 0);
	}
	const sharpen = (f, by) => clamp((f - 0.5) * by + 0.5, 0, 1);
	// Sixteen colours picked from the painting: spread out first, then settled on what the picture uses most.
	function sixteen(lab) {
		const weight = new Float64Array(PAL.length);
		for (const l of [WORLD.sky, WORLD.clouds, WORLD.far, WORLD.mid, WORLD.near, WORLD.line]) for (let k = 0; k < l.px.length; k += 3) if (l.px[k] !== NONE) weight[l.px[k]] += 1;
		const pool = [];
		for (let i = 0; i < weight.length; i++) if (weight[i] > 0 && nightValue(i) != null) pool.push(i);
		const dist = (p, q) => (p[0] - q[0]) ** 2 * 1.4 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2;
		let centres = [lab[pool.reduce((m, i) => (weight[i] > weight[m] ? i : m), pool[0])]];
		while (centres.length < 16) {
			let best = pool[0], score = -1;
			for (const i of pool) { const d = Math.min(...centres.map((c) => dist(lab[i], c))) * weight[i] ** 0.3; if (d > score) { score = d; best = i; } }
			centres.push(lab[best]);
		}
		for (let round = 0; round < 14; round++) {
			const sum = centres.map(() => [0, 0, 0, 0]);
			for (const i of pool) {
				let k = 0, d = Infinity;
				centres.forEach((c, n) => { const e = dist(lab[i], c); if (e < d) { d = e; k = n; } });
				const w = weight[i] ** 0.4;
				sum[k][0] += lab[i][0] * w; sum[k][1] += lab[i][1] * w; sum[k][2] += lab[i][2] * w; sum[k][3] += w;
			}
			centres = centres.map((c, n) => (sum[n][3] ? [sum[n][0] / sum[n][3], sum[n][1] / sum[n][3], sum[n][2] / sum[n][3]] : c));
		}
		const out = [];
		for (const c of centres) { let k = -1, d = Infinity; for (const i of pool) { const e = dist(lab[i], c); if (e < d && !out.includes(i)) { d = e; k = i; } } if (k >= 0) out.push(k); }
		return out;
	}
	function plan(stage) {
		const lab = PAL.map((c) => W.toLab(c));
		const lo = new Uint8Array(PAL.length), hi = new Uint8Array(PAL.length), mixv = new Float32Array(PAL.length);
		const chosen = stage === 2 ? sixteen(lab) : null;
		for (let i = 0; i < PAL.length; i++) {
			const v = nightValue(i);
			lo[i] = hi[i] = i;
			if (v == null) continue;
			if (stage < 2) {
				const tones = stage === 0 ? TONE2 : TONE4;
				const p = clamp(v, 0, 1) * (tones.length - 1), k = Math.min(tones.length - 2, Math.floor(p));
				lo[i] = tones[k]; hi[i] = tones[k + 1]; mixv[i] = sharpen(p - k, stage === 0 ? 12 : 4);
				continue;
			}
			let best = Infinity;
			const c = lab[i];
			for (const p of chosen) for (const q of chosen) {
				const A = lab[p], B = lab[q];
				const far = (A[0] - B[0]) ** 2 + (A[1] - B[1]) ** 2 + (A[2] - B[2]) ** 2;
				for (let step = 0; step <= 8; step++) {
					const t = step / 8;
					const cost = (A[0] + (B[0] - A[0]) * t - c[0]) ** 2 * 1.6 + (A[1] + (B[1] - A[1]) * t - c[1]) ** 2 + (A[2] + (B[2] - A[2]) * t - c[2]) ** 2 + (t > 0 && t < 1 ? far * 0.22 : 0);
					if (cost < best) { best = cost; lo[i] = p; hi[i] = q; mixv[i] = sharpen(t, 2.2); }
				}
			}
		}
		return { lo, hi, mix: mixv, chosen };
	}
	const PLANS = [0, 1, 2].map((st) => plan(st));
	const STAGES = PLANS.map((p) => p.chosen);

	// Turn the picture into screen colours. `depth` is 0..3; a bloom spreads a deeper depth out from a point.
	function toRGBA(f, idx, pal, depth, bloom, rgba) {
		const { vw, vh } = f;
		for (let y = 0; y < vh; y++)
			for (let x = 0; x < vw; x++) {
				const o = y * vw + x;
				let d = depth;
				if (bloom) {
					const dist = Math.hypot(x - bloom.x, (y - bloom.y) * 1.2);
					if (dist + (bayer(x, y) - 0.5) * 22 < bloom.r) d = bloom.to;
				}
				let i = idx[o];
				if (d < 3) { const p = PLANS[d]; i = p.mix[i] > bayer(x, y) ? p.hi[i] : p.lo[i]; }
				const c = pal[i];
				rgba[o * 4] = c[0]; rgba[o * 4 + 1] = c[1]; rgba[o * 4 + 2] = c[2]; rgba[o * 4 + 3] = 255;
			}
		return rgba;
	}

	Object.assign(W, { frameOf, cycle, compose, toRGBA, STAGES });
})(typeof globalThis !== 'undefined' ? globalThis : this);
