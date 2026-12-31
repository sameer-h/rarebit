import type { Palette } from './palette.ts';

type Rgb = [number, number, number];

const mix = (a: Rgb, b: Rgb, k: number): Rgb => [
	Math.round(a[0] + (b[0] - a[0]) * k),
	Math.round(a[1] + (b[1] - a[1]) * k),
	Math.round(a[2] + (b[2] - a[2]) * k),
];

export function cyclePalette(
	p: Palette,
	t: number,
	out: Uint8Array,
): Uint8Array {
	const base = p.rgb;
	const at = (i: number): Rgb => base[i] ?? [0, 0, 0];
	const put = (i: number, c: Rgb) => {
		out[i * 4] = c[0];
		out[i * 4 + 1] = c[1];
		out[i * 4 + 2] = c[2];
		out[i * 4 + 3] = 255;
	};
	for (let i = 0; i < 256; i++) put(i, i < base.length ? at(i) : [0, 0, 0]);
	const st = p.ramp.star;
	const sh = p.ramp.shim;
	const fl = p.ramp.fly;
	const wn = p.ramp.win;
	if (st)
		for (let i = 0; i < st.n; i++) {
			const k = 0.5 + 0.5 * Math.sin(t / (380 + i * 97) + i * 2.1);
			put(st.a + i, mix(at(st.a + Math.max(0, i - 2)), at(st.a + i), k));
		}
	if (sh) {
		const turn = (t / 130) % sh.n;
		for (let i = 0; i < sh.n; i++) {
			const q = (i + turn) % sh.n;
			const a = Math.floor(q);
			const k = q - a;
			put(sh.a + i, mix(at(sh.a + a), at(sh.a + ((a + 1) % sh.n)), k));
		}
	}
	if (fl)
		for (let i = 0; i < fl.n; i++)
			put(
				fl.a + i,
				mix(
					at(fl.a),
					at(fl.a + fl.n - 1),
					Math.max(0, Math.sin(t / 420 + i * 1.7)) ** 2,
				),
			);
	if (wn) put(wn.a, mix(at(wn.a), at(wn.a + 3), 0.5 + 0.5 * Math.sin(t / 900)));
	return out;
}
