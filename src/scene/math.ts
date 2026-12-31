export const BAYER: readonly number[] = [
	0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5,
];

export function cell(x: number, y: number): number {
	return BAYER[(y & 3) * 4 + (x & 3)] ?? 0;
}

export const bayer = (x: number, y: number): number => (cell(x, y) + 0.5) / 16;

export const clamp = (v: number, a: number, b: number): number =>
	// biome-ignore lint/complexity/useMathMinMax: the sketch's exact branch order, kept for bit-equal results
	v < a ? a : v > b ? b : v;

export const gauss = (d: number, s: number): number =>
	Math.exp(-((d / s) ** 2));

export function hash(x: number, y: number, s: number): number {
	let h =
		Math.imul(x | 0, 374761393) ^
		Math.imul(y | 0, 668265263) ^
		Math.imul(s | 0, 1274126177);
	h = Math.imul(h ^ (h >>> 13), 1274126177);
	return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function vnoise(x: number, y: number, s: number): number {
	const xi = Math.floor(x),
		yi = Math.floor(y),
		xf = x - xi,
		yf = y - yi;
	const u = xf * xf * (3 - 2 * xf),
		v = yf * yf * (3 - 2 * yf);
	const a = hash(xi, yi, s),
		b = hash(xi + 1, yi, s),
		c = hash(xi, yi + 1, s),
		d = hash(xi + 1, yi + 1, s);
	return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

export function fbm(x: number, y: number, s: number, oct: number): number {
	let amp = 0.5,
		f = 1,
		sum = 0,
		norm = 0;
	for (let i = 0; i < oct; i++) {
		sum += amp * vnoise(x * f, y * f, s + i * 17);
		norm += amp;
		amp *= 0.5;
		f *= 2.03;
	}
	return sum / norm;
}

export const sag = (
	xa: number,
	xb: number,
	y: number,
	s: number,
	x: number,
): number => {
	const u = (x - xa) / (xb - xa);
	return y + s * 4 * u * (1 - u);
};
