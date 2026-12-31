// Throwaway concept, second pass. The moving demo: what happens over time, with no page code in it,
// so Node can step it frame by frame for checking and a browser can run it live.
(function (root) {
	'use strict';
	const W = root.Wire;
	const { PAL, SLOT, RAMP, LEVELS, POLE_X, POLE_COUNT, POLE_TOP, ARM_Y, clamp, hash, sag } = W;

	const FONT = {
		A: '01110/10001/10001/11111/10001/10001/10001', B: '11110/10001/10001/11110/10001/10001/11110', C: '01111/10000/10000/10000/10000/10000/01111', D: '11110/10001/10001/10001/10001/10001/11110',
		E: '11111/10000/10000/11110/10000/10000/11111', F: '11111/10000/10000/11110/10000/10000/10000', G: '01111/10000/10000/10011/10001/10001/01111', H: '10001/10001/10001/11111/10001/10001/10001',
		I: '11111/00100/00100/00100/00100/00100/11111', J: '00111/00010/00010/00010/00010/10010/01100', K: '10001/10010/10100/11000/10100/10010/10001', L: '10000/10000/10000/10000/10000/10000/11111',
		M: '10001/11011/10101/10101/10001/10001/10001', N: '10001/11001/10101/10011/10001/10001/10001', O: '01110/10001/10001/10001/10001/10001/01110', P: '11110/10001/10001/11110/10000/10000/10000',
		Q: '01110/10001/10001/10001/10101/10010/01101', R: '11110/10001/10001/11110/10100/10010/10001', S: '01111/10000/10000/01110/00001/00001/11110', T: '11111/00100/00100/00100/00100/00100/00100',
		U: '10001/10001/10001/10001/10001/10001/01110', V: '10001/10001/10001/10001/10001/01010/00100', W: '10001/10001/10001/10101/10101/11011/10001', X: '10001/10001/01010/00100/01010/10001/10001',
		Y: '10001/10001/01010/00100/00100/00100/00100', Z: '11111/00001/00010/00100/01000/10000/11111', 0: '01110/10001/10011/10101/11001/10001/01110', 1: '00100/01100/00100/00100/00100/00100/01110',
		2: '01110/10001/00001/00010/00100/01000/11111', 3: '11110/00001/00001/01110/00001/00001/11110', 4: '00010/00110/01010/10010/11111/00010/00010', 5: '11111/10000/11110/00001/00001/10001/01110',
		6: '01110/10000/10000/11110/10001/10001/01110', 7: '11111/00001/00010/00100/01000/01000/01000', 8: '01110/10001/10001/01110/10001/10001/01110', 9: '01110/10001/10001/01111/00001/00001/01110',
		' ': '00000/00000/00000/00000/00000/00000/00000', '-': '00000/00000/00000/11111/00000/00000/00000', '.': '00000/00000/00000/00000/00000/00000/00100', ':': '00000/00100/00000/00000/00100/00000/00000',
		'>': '10000/01000/00100/00010/00100/01000/10000', _: '00000/00000/00000/00000/00000/00000/11111', '/': '00001/00001/00010/00100/01000/10000/10000', '+': '00000/00100/00100/11111/00100/00100/00000',
	};
	function hud(f, rgba) {
		const { vw, vh } = f;
		const px = (x, y, name) => { if (x < 0 || y < 0 || x >= vw || y >= vh) return; const c = PAL[SLOT[name]], o = (y * vw + x) * 4; rgba[o] = c[0]; rgba[o + 1] = c[1]; rgba[o + 2] = c[2]; };
		const rect = (x, y, w, h, name) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) px(x + i, y + j, name); };
		const text = (str, x, y, name) => { [...str].forEach((ch, n) => (FONT[ch] || FONT[' ']).split('/').forEach((row, j) => [...row].forEach((b, i) => b === '1' && px(x + n * 6 + i, y + j, name)))); return str.length * 6 - 1; };
		const panel = (x, y, w, h) => { rect(x, y, w, h, 'k1'); rect(x + 1, y, w - 2, 1, 'k2'); rect(x + 1, y + h - 1, w - 2, 1, 'k2'); rect(x, y + 1, 1, h - 2, 'k2'); rect(x + w - 1, y + 1, 1, h - 2, 'k2'); px(x, y, 'k0'); px(x + w - 1, y, 'k0'); px(x, y + h - 1, 'k0'); px(x + w - 1, y + h - 1, 'k0'); };
		return { px, rect, text, panel };
	}

	const HOP_SHORT = 417, HOP_LONG = 278, SETTLE_MS = 520, ARC = 30, SEAT_DX = -5, SEAT_Y = POLE_TOP - 2;
	const SAMPLE = [['CHROME', 2], ['FIREFOX', 2], ['VIVALDI', 6]]; // made-up values, for the motion only
	const RANK = ['1-BIT   2 COLOURS', '2-BIT   4 COLOURS', '4-BIT   16 COLOURS', '8-BIT   256 COLOURS'];
	const depthOf = (bits) => (bits < 2 ? 0 : bits < 4 ? 1 : bits < 8 ? 2 : 3);

	function create(vw, vh) {
		const f = W.frameOf(vw, vh);
		const S = { f };
		const R = () => root.Rabbit;
		function restart() {
			Object.assign(S, { t: S.t || 0, mode: 'home', homeT: 0, dusk: null, pending: null, pole: 1, bits: 0, depth: 3, lamps: new Array(POLE_COUNT).fill(null), litAt: new Array(POLE_COUNT).fill(-1e9), queue: [], hop: null, settle: null, sparks: [], bloom: null, lights: 0, answer: '', worth: 0, hopMs: HOP_SHORT, script: 0, quiet: 0, hold: 0, auto: S.auto !== false, fadeIn: 500 });
			S.rabbit = { x: POLE_X(1) + SEAT_DX, y: SEAT_Y, pose: R() ? R().seated() : null };
			S.cam = clamp(S.rabbit.x - 0.36 * vw, 0, 1e9);
			S.birds = [[2, 38], [2, 45], [3, 70], [5, 30], [5, 37], [5, 44], [7, 60], [9, 52], [9, 59], [11, 40]].map(([p, dx]) => {
				const a = POLE_X(p), x = a + dx;
				return { x, y: Math.round(sag(a, a + 120, ARM_Y - 3, 12, x + 13)) - 1, fly: false, wing: 0, vx: 0, vy: 0, home: p };
			});
		}
		restart();

		function begin() {
			if (S.mode !== 'home') return;
			S.mode = 'play';
			S.dusk = { age: 0 };
			S.quiet = 0;
		}
		function press(n, label) {
			if (S.mode === 'home') { begin(); S.pending = [n, label]; return true; }
			if (S.dusk) { S.pending = [n, label]; return true; }
			if (S.hop || S.queue.length || S.settle) return false;
			if (S.pole + n > POLE_COUNT - 2) { restart(); begin(); S.pending = [n, label]; return true; }
			S.answer = label || 'WORTH ' + n;
			S.worth = n;
			S.hopMs = n <= 5 ? HOP_SHORT : HOP_LONG;
			S.lights = 0;
			for (let i = 0; i < n; i++) S.queue.push(i);
			S.quiet = 0;
			return true;
		}

		function land(level) {
			S.pole += 1;
			S.bits += 1;
			S.lights += 1;
			S.lamps[S.pole] = level;
			S.litAt[S.pole] = S.t;
			const lx = POLE_X(S.pole) + 14, ly = ARM_Y + 11;
			for (let k = 0; k < 14; k++) {
				const a = hash(k, S.pole, 5) * Math.PI * 2, sp = 0.03 + 0.07 * hash(k, S.pole, 6);
				S.sparks.push({ x: lx, y: ly, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 0.03, life: 260 + 260 * hash(k, S.pole, 7), age: 0, c: k % 3 ? SLOT[LEVELS[level]] : SLOT['core' + level] });
			}
			const d = depthOf(S.bits);
			if (d > S.depth && !(S.bloom && S.bloom.to >= d)) S.bloom = { wx: lx, wy: ly, age: 0, to: d, from: S.depth };
		}

		function step(dt) {
			S.t += dt;
			S.fadeIn = Math.max(0, S.fadeIn - dt);
			if (S.mode === 'home') { S.homeT += dt; if (S.auto && S.homeT > 5200) begin(); }
			if (S.dusk) { S.dusk.age += dt; if (S.dusk.age >= 1000) { S.dusk = null; S.depth = 0; if (S.pending) { const p = S.pending; S.pending = null; press(p[0], p[1]); } } }
			const rig = R();
			let left = dt;
			while (left > 0) {
				if (!S.hop && S.queue.length) { S.hop = { from: S.pole, level: S.queue.shift(), u: 0 }; S.settle = null; }
				if (!S.hop) break;
				const need = (1 - S.hop.u) * S.hopMs;
				const use = Math.min(left, need);
				S.hop.u += use / S.hopMs;
				left -= use;
				if (S.hop.u >= 1 - 1e-9) {
					const level = S.hop.level;
					S.hop = null;
					land(level);
					if (!S.queue.length) S.settle = { v: 0 };
				}
			}
			if (S.hop) {
				const h = rig ? rig.hop(S.hop.u) : { travel: S.hop.u, lift: 4 * S.hop.u * (1 - S.hop.u), pose: null };
				S.rabbit = { x: POLE_X(S.hop.from) + SEAT_DX + h.travel * 120, y: SEAT_Y - h.lift * ARC, pose: h.pose };
			} else if (S.settle) {
				S.settle.v += dt / SETTLE_MS;
				S.rabbit = { x: POLE_X(S.pole) + SEAT_DX, y: SEAT_Y, pose: rig ? rig.settle(Math.min(1, S.settle.v)) : null };
				if (S.settle.v >= 1) S.settle = null;
			} else S.rabbit = { x: POLE_X(S.pole) + SEAT_DX, y: SEAT_Y, pose: rig ? rig.idle(S.t) : null };

			// The camera leads a little in the direction of travel and eases after the rabbit.
			const aim = clamp(S.rabbit.x - 0.36 * vw + (S.hop || S.queue.length ? 26 : 0), 0, POLE_X(POLE_COUNT - 1) - vw + 60);
			S.cam += (aim - S.cam) * (1 - Math.exp(-dt / 170));
			if (Math.abs(aim - S.cam) < 0.3) S.cam = aim;

			for (const b of S.birds) {
				if (!b.fly && S.rabbit.x > b.x - 64 && (S.hop || S.queue.length)) { b.fly = true; b.vx = (hash(b.x, 1, 3) - 0.35) * 0.09; b.vy = -0.05 - 0.04 * hash(b.x, 2, 3); }
				if (b.fly) { b.x += b.vx * dt; b.y += b.vy * dt; b.vy -= 0.00002 * dt; b.wing = Math.floor(S.t / 90 + b.home) % 2; }
			}
			for (const s of S.sparks) { s.age += dt; s.x += s.vx * dt; s.y += s.vy * dt; s.vy += 0.00022 * dt; }
			S.sparks = S.sparks.filter((s) => s.age < s.life);
			if (S.bloom) { S.bloom.age += dt; if (S.bloom.age >= 900) { S.depth = S.bloom.to; S.bloom = null; } }

			// With nobody at the keys, play three sample answers, hold, and start again.
			const busy = S.hop || S.queue.length || S.settle || S.dusk || S.mode === 'home';
			if (S.auto && !busy) {
				S.quiet += dt;
				if (S.script < SAMPLE.length) { if (S.quiet > 1500) { press(SAMPLE[S.script][1], SAMPLE[S.script][0]); S.script += 1; } }
				else if (S.quiet > 5200) restart();
			}
		}

		const glow = (p) => {
			const since = S.t - S.litAt[p];
			const flick = 1 + 0.05 * Math.sin(S.t / 140 + p * 1.7) + 0.03 * Math.sin(S.t / 53 + p);
			if (since < 90) return 0.25 + 1.3 * (since / 90);
			if (since < 420) return flick * (1 + 0.55 * (1 - (since - 90) / 330) ** 2);
			return flick;
		};

		function render(rgba) {
			const cam = Math.round(S.cam);
			const st = { cam, t: S.t, lamp: (i) => S.lamps[i], glow, rabbit: S.rabbit, birds: S.birds, sparks: S.sparks };
			const idx = W.compose(f, st);
			let bloom = null;
			if (S.bloom) {
				const k = S.bloom.age / 900;
				bloom = { x: S.bloom.wx - cam, y: S.bloom.wy - f.vy, r: (k * k * 0.75 + k * 0.25) * (Math.hypot(vw, vh) * 1.25) + 4, to: S.bloom.to };
			}
			let depth = S.depth;
			if (S.dusk) {
				const k = S.dusk.age / 1000;
				depth = 0;
				bloom = { x: S.rabbit.x + 8 - cam, y: S.rabbit.y - 12 - f.vy, r: (1 - k) ** 2.2 * (Math.hypot(vw, vh) * 1.2) - 12, to: 3 };
			}
			W.toRGBA(f, idx, W.cycle(S.t), depth, bloom, rgba);
			const h = hud(f, rgba);
			if (S.mode === 'home' || S.dusk) title(h, S.mode === 'home' ? 0 : S.dusk.age / 1000);
			if (S.mode === 'home') { fade(); return rgba; }
			const pw = Math.min(150, vw - 16);
			h.panel(8, 8, pw, 31);
			h.text('NAME A WEB BROWSER', 14, 14, 'k3');
			const caret = !S.answer && Math.floor(S.t / 450) % 2 === 0 ? '_' : '';
			h.text('> ' + S.answer + caret, 14, 26, 'k5');
			h.panel(8, 42, pw, 19);
			for (let i = 0; i < 8; i++) { h.rect(14 + i * 12, 47, 9, 9, 'k2'); h.rect(15 + i * 12, 48, 7, 7, i < S.lights ? LEVELS[i] : 'k0'); }
			if (S.lights) h.text('+' + S.lights, 14 + 8 * 12 + 4, 48, 'k5');
			const depthShown = S.bloom ? S.bloom.to : S.depth;
			const right = [String(S.bits) + ' / 48 BITS', RANK[depthShown]];
			if (S.dusk) { /* nothing yet */ } else if (vw >= 330) right.forEach((line, n) => { const w = line.length * 6 - 1; h.rect(vw - 14 - w - 4, 9 + n * 12, w + 8, 11, 'k1'); h.text(line, vw - 14 - w, 11 + n * 12, n ? 'k3' : 'k5'); });
			else { const line = String(S.bits) + ' BITS'; h.text(line, 14, 66, 'k5'); }
			fade();
			return rgba;
			function fade() { if (S.fadeIn > 0) { const k = S.fadeIn / 500; for (let i = 0; i < rgba.length; i += 4) { rgba[i] *= 1 - k; rgba[i + 1] *= 1 - k; rgba[i + 2] *= 1 - k; } } }
		}

		// The title: eight paper lanterns let go into the sky, one per letter and one for the cursor.
		// They bob on the air, and each lights in its level colour. When a round starts they rise away.
		function title(h, leaving) {
			const word = 'RAREBIT';
			const pitch = vw < 260 ? 17 : 19;
			const x0 = Math.round(vw < 330 ? (vw - pitch * 8) / 2 + 2 : vw * 0.36 + 34);
			const y0 = Math.round(vh * (vw < 330 ? 0.16 : 0.15));
			const step = Math.floor(S.t / 110);
			for (let i = 0; i < 8; i++) {
				const litFor = S.homeT - (900 + i * 170);
				const on = litFor > 0;
				const bx = x0 + i * pitch + Math.round(Math.sin(step / 9 + i * 0.8) * 1.3);
				const by = y0 + (i % 2 ? 5 : 0) + Math.round(Math.sin(step / 6.5 + i * 1.1) * 2.4) - Math.round(leaving ** 2 * (vh * 0.5 + i * 9));
				const lv = W.LEVELS[i], core = 'core' + i, halo = 'halo' + i;
				// A soft ring of light around a lit lantern.
				if (on) for (let dy = -6; dy <= 22; dy++) for (let dx = -6; dx <= 18; dx++) {
					const d = Math.hypot(dx - 6, (dy - 8) * 0.85);
					if (d > 7 && d < 12.5 && (12.5 - d) / 7 > W.bayer(bx + dx, by + dy)) h.px(bx + dx, by + dy, halo);
				}
				const shell = on ? lv : 'k2', inner = on ? core : 'k1';
				h.rect(bx + 2, by, 9, 1, shell);
				h.rect(bx + 1, by + 1, 11, 1, shell);
				h.rect(bx, by + 2, 13, 11, shell);
				h.rect(bx + 1, by + 13, 11, 1, shell);
				h.rect(bx + 2, by + 14, 9, 1, shell);
				h.rect(bx + 2, by + 9, 9, 4, inner);
				h.rect(bx + 3, by + 13, 7, 1, inner);
				if (on && litFor < 160) h.rect(bx + 1, by + 2, 11, 11, core);
				h.rect(bx + 5, by + 15, 3, 2, on ? 'a2' : 'k2');
				if (on) h.px(bx + 6, by + 16, 'b7');
				if (i < 7) h.text(word[i], bx + 4, by + 3, 'k0');
				else h.rect(bx + 4, by + 3, 5, 7, 'k0');
			}
			if (!leaving) {
				const line = 'LIGHT THE LINE';
				const tx = Math.round(x0 + (pitch * 8 - 6 - (line.length * 6 - 1)) / 2);
				if (S.homeT > 2500) { h.text(line, tx + 1, y0 + 34, 'k0'); h.text(line, tx, y0 + 33, 'k5'); }
			}
		}
		return { S, step, render, press, restart, frame: f };
	}

	root.WireDemo = { create, hud, SAMPLE };
})(typeof globalThis !== 'undefined' ? globalThis : this);
