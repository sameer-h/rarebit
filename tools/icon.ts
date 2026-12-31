import type { Sprite } from './sprites/spr.ts';

export function iconSvg(sprite: Sprite, colours: Map<string, string>): string {
	const frame =
		sprite.frames.find((f) => f.name === 'idle') ?? sprite.frames[0];
	if (frame === undefined) throw new Error(`${sprite.name} has no frame`);
	const rects: string[] = [];
	frame.rows.forEach((row, y) => {
		let x = 0;
		while (x < row.length) {
			const slot = row[x];
			if (!slot) {
				x++;
				continue;
			}
			let len = 1;
			while (row[x + len] === slot) len++;
			const fill = colours.get(slot);
			if (fill === undefined) throw new Error(`no colour for slot ${slot}`);
			rects.push(
				`<rect x="${x}" y="${y}" width="${len}" height="1" fill="${fill}"/>`,
			);
			x += len;
		}
	});
	return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${sprite.w} ${sprite.h}" shape-rendering="crispEdges">${rects.join('')}</svg>\n`;
}
