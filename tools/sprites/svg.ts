import type { Slot } from '../theme/pal.ts';
import type { Frame, Sprite } from './spr.ts';

export function frameToPaths(f: Frame): { slot: Slot; d: string }[] {
	const byslot = new Map<Slot, string>();
	f.rows.forEach((row, y) => {
		let x = 0;
		while (x < row.length) {
			const slot = row[x];
			if (!slot) {
				x++;
				continue;
			}
			let len = 1;
			while (row[x + len] === slot) len++;
			byslot.set(slot, `${byslot.get(slot) ?? ''}M${x} ${y}h${len}v1h-${len}z`);
			x += len;
		}
	});
	return [...byslot].map(([slot, d]) => ({ slot, d }));
}

export function spriteSheetSvg(sprites: Sprite[]): string {
	const symbols = sprites.flatMap((s) =>
		s.frames.map((f) => {
			const paths = frameToPaths(f)
				.map((p) => `<path fill="var(--${p.slot})" d="${p.d}"/>`)
				.join('');
			return `<symbol id="spr-${s.name}-${f.name}" viewBox="0 0 ${s.w} ${s.h}" shape-rendering="crispEdges">${paths}</symbol>`;
		}),
	);
	return `<svg xmlns="http://www.w3.org/2000/svg" width="0" height="0" style="position:absolute" aria-hidden="true">${symbols.join('')}</svg>`;
}
