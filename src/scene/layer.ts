export const NONE = 255;

export interface Layer {
	readonly w: number;
	readonly h: number;
	readonly px: Uint8Array;
}

export interface Canvas extends Layer {
	set(x: number, y: number, i: number): void;
	get(x: number, y: number): number;
	rect(x: number, y: number, w: number, h: number, i: number): void;
	line(x0: number, y0: number, x1: number, y1: number, i: number): void;
}

export function makeLayer(w: number, h: number): Canvas {
	const px = new Uint8Array(w * h).fill(NONE);
	const canvas: Canvas = {
		w,
		h,
		px,
		set(x, y, i) {
			x = Math.round(x);
			y = Math.round(y);
			if (x >= 0 && y >= 0 && x < w && y < h) px[y * w + x] = i;
		},
		get(x, y) {
			return x >= 0 && y >= 0 && x < w && y < h
				? (px[y * w + x] ?? NONE)
				: NONE;
		},
		rect(x, y, a, b, i) {
			for (let j = 0; j < b; j++)
				for (let k = 0; k < a; k++) canvas.set(x + k, y + j, i);
		},
		line(x0, y0, x1, y1, i) {
			const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
			for (let k = 0; k <= n; k++)
				canvas.set(x0 + ((x1 - x0) * k) / n, y0 + ((y1 - y0) * k) / n, i);
		},
	};
	return canvas;
}
