import { bayer } from './math.ts';
import type { World } from './place.ts';
import type { Viewport } from './view.ts';

export interface TitleArt {
	word: string;
	glyphs: Record<string, string>;
	colours: {
		ink: string;
		shell: string;
		inner: string;
		flame: string;
		tip: string;
	};
}

type Put = (x: number, y: number, idx: number) => void;

const LEVELS = 8;

function px(vp: Viewport, put: Put, x: number, y: number, idx: number) {
	if (x < 0 || y < 0 || x >= vp.vw || y >= vp.vh) return;
	put(x, y, idx);
}

function rect(
	vp: Viewport,
	put: Put,
	x: number,
	y: number,
	rw: number,
	rh: number,
	idx: number,
) {
	for (let j = 0; j < rh; j++)
		for (let i = 0; i < rw; i++) px(vp, put, x + i, y + j, idx);
}

function glyph(
	vp: Viewport,
	put: Put,
	rows: string,
	x: number,
	y: number,
	idx: number,
) {
	let i = 0;
	let j = 0;
	for (let k = 0; k < rows.length; k++) {
		const ch = rows[k];
		if (ch === '/') {
			j += 1;
			i = 0;
			continue;
		}
		if (ch === '1') px(vp, put, x + i, y + j, idx);
		i += 1;
	}
}

export function drawTitle(
	art: TitleArt,
	w: World,
	vp: Viewport,
	homeT: number,
	t: number,
	leaving: number,
	reduced: boolean,
	put: Put,
): void {
	if (reduced && leaving > 0) return;
	const { vw, vh } = vp;
	const slots = w.palette.slot;
	const ink = slots[art.colours.ink] ?? 0;
	const unlitShell = slots[art.colours.shell] ?? 0;
	const unlitInner = slots[art.colours.inner] ?? 0;
	const flame = slots[art.colours.flame] ?? 0;
	const tip = slots[art.colours.tip] ?? 0;

	const count = art.word.length + 1;
	const pitch = vw < 260 ? 17 : 19;
	const x0 = Math.round(
		vw < 330 ? (vw - pitch * count) / 2 + 2 : vw * 0.36 + 34,
	);
	const y0 = Math.round(vh * (vw < 330 ? 0.16 : 0.15));
	const step = Math.floor(t / 110);
	for (let i = 0; i < count; i++) {
		const litFor = homeT - (900 + i * 170);
		const on = reduced || litFor > 0;
		const bobX = reduced ? 0 : Math.round(Math.sin(step / 9 + i * 0.8) * 1.3);
		const bobY = reduced ? 0 : Math.round(Math.sin(step / 6.5 + i * 1.1) * 2.4);
		const bx = x0 + i * pitch + bobX;
		const by =
			y0 +
			(i % 2 ? 5 : 0) +
			bobY -
			Math.round(leaving ** 2 * (vh * 0.5 + i * 9));
		const lv = w.lantern.level[i % LEVELS] ?? 0;
		const core = w.lantern.core[i % LEVELS] ?? 0;
		const halo = w.lantern.halo[i % LEVELS] ?? 0;
		if (on)
			for (let dy = -6; dy <= 22; dy++)
				for (let dx = -6; dx <= 18; dx++) {
					const d = Math.hypot(dx - 6, (dy - 8) * 0.85);
					if (d > 7 && d < 12.5 && (12.5 - d) / 7 > bayer(bx + dx, by + dy))
						px(vp, put, bx + dx, by + dy, halo);
				}
		const shell = on ? lv : unlitShell;
		const inner = on ? core : unlitInner;
		rect(vp, put, bx + 2, by, 9, 1, shell);
		rect(vp, put, bx + 1, by + 1, 11, 1, shell);
		rect(vp, put, bx, by + 2, 13, 11, shell);
		rect(vp, put, bx + 1, by + 13, 11, 1, shell);
		rect(vp, put, bx + 2, by + 14, 9, 1, shell);
		rect(vp, put, bx + 2, by + 9, 9, 4, inner);
		rect(vp, put, bx + 3, by + 13, 7, 1, inner);
		if (!reduced && on && litFor < 160)
			rect(vp, put, bx + 1, by + 2, 11, 11, core);
		rect(vp, put, bx + 5, by + 15, 3, 2, on ? flame : unlitShell);
		if (on) px(vp, put, bx + 6, by + 16, tip);
		const ch = art.word[i];
		if (ch !== undefined)
			glyph(vp, put, art.glyphs[ch] ?? '', bx + 4, by + 3, ink);
		else rect(vp, put, bx + 4, by + 3, 5, 7, ink);
	}
}
