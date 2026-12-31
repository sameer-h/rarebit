function channels(hex: string): [number, number, number] {
	const n = Number.parseInt(hex.slice(1), 16);
	return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function linear(c: number): number {
	const s = c / 255;
	return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

export function hexToOklab(hex: string): { L: number; a: number; b: number } {
	const [r, g, b] = channels(hex).map(linear) as [number, number, number];
	const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
	const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
	const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
	return {
		L: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
		a: 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
		b: 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
	};
}

function luminance(hex: string): number {
	const [r, g, b] = channels(hex).map(linear) as [number, number, number];
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(hexA: string, hexB: string): number {
	const a = luminance(hexA);
	const b = luminance(hexB);
	return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

// `hex` with a share `s` of `over` mixed into each sRGB channel: c·(1 − s) + over·s.
export function mixHex(hex: string, over: string, s: number): string {
	const a = channels(hex);
	const b = channels(over);
	return `#${a
		.map((c, i) =>
			Math.round(c * (1 - s) + (b[i] as number) * s)
				.toString(16)
				.padStart(2, '0'),
		)
		.join('')}`;
}
