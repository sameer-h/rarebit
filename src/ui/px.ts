// One art pixel is a whole number (k) of device pixels, so edges stay crisp.
// 196 art pixels is 28 columns of the 7-pixel-wide font.
const ART_COLUMNS_WIDTH = 196;
const FONT_ROWS = 11;
const SMALLEST_TEXT = 13;
const A_BIT_SMALLER = 0.8;

function fineSteps(k: number, dpr: number): number {
	const step = dpr >= 2 ? 0.5 : 1;
	const wanted = A_BIT_SMALLER * k;
	let best = k;
	for (let n = k - step; (FONT_ROWS * n) / dpr >= SMALLEST_TEXT; n -= step)
		if (best === k || Math.abs(n - wanted) < Math.abs(best - wanted)) best = n;
	return best;
}

export function pxUnit(
	dpr: number,
	vw: number,
	vh: number,
): { k: number; cssPx: number; finePx: number } {
	let k = Math.max(
		Math.ceil(1.5 * dpr),
		Math.floor(dpr * Math.min(vw / 224, vh / 300)),
	);
	k = Math.min(k, Math.floor(3 * dpr));
	while ((ART_COLUMNS_WIDTH * k) / dpr > vw && k > 1) k -= 1;
	return { k, cssPx: k / dpr, finePx: fineSteps(k, dpr) / dpr };
}

export function applyPx(win: Window): void {
	const run = () => {
		const { cssPx, finePx } = pxUnit(
			win.devicePixelRatio || 1,
			win.innerWidth,
			win.innerHeight,
		);
		const { style } = win.document.documentElement;
		style.setProperty('--px', `${cssPx}px`);
		style.setProperty('--fine', `${finePx}px`);
	};
	run();
	win.addEventListener('resize', run);
}
