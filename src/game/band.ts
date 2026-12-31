export interface BandInput {
	windowH: number;
	panelBottom: number;
	visibleBottom: number;
	cssPerScene: number;
	vh: number;
	poleTop: number;
}

export interface Band {
	poleAt: number;
	above: number;
	room: number;
	show: boolean;
}

const HEAD = 58;
const FOOT = 22;
const REST = 0.47;

const positive = (n: number): boolean => Number.isFinite(n) && n > 0;

export function bandOf(i: BandInput): Band {
	if (!positive(i.cssPerScene) || !positive(i.vh))
		return { poleAt: REST, above: 0, room: 0, show: false };
	const top = positive(i.panelBottom) ? i.panelBottom / i.cssPerScene : 0;
	const seen = Number.isFinite(i.visibleBottom)
		? Math.min(i.visibleBottom, i.windowH)
		: i.windowH;
	const bottom = seen / i.cssPerScene;
	const room = Math.max(0, bottom - top);
	const show = room >= HEAD + FOOT;
	const wanted = Math.max(REST * i.vh, top + HEAD);
	const perch = show
		? Math.min(Math.max(wanted, 0), bottom - FOOT)
		: Math.max(0, bottom - FOOT);
	return {
		poleAt: perch / i.vh,
		above: Math.max(0, Math.ceil(perch - i.poleTop)),
		room,
		show,
	};
}

export function visibleBottom(
	vv: { height: number; offsetTop: number; scale: number } | null,
	windowH: number,
	pretend = 0,
): number {
	const keyboard =
		vv !== null && positive(vv.height) && vv.height * vv.scale < windowH - 1;
	if (!keyboard) return Math.max(0, windowH - pretend);
	return Math.max(0, Math.min(windowH, vv.offsetTop + vv.height));
}

export function foldAfter(
	foldedAt: number | null,
	result: number | null,
	show: boolean,
): number | null {
	if (result === null) return null;
	if (foldedAt === result) return foldedAt;
	return show ? null : result;
}

export function heldBand(held: Band, next: Band, holding: boolean): Band {
	return holding && !next.show ? held : next;
}

export function trimAfter(
	trim: 0 | 1 | 2,
	boxBottom: number,
	height: number,
	wide: boolean,
): 0 | 1 | 2 {
	if (wide || !Number.isFinite(boxBottom) || !positive(height)) return trim;
	if (boxBottom <= 0.45 * height) return trim;
	return trim === 0 ? 1 : 2;
}
