import { crc32, deflateSync } from 'node:zlib';
import type { Slot } from '../theme/pal.ts';
import type { Frame } from './spr.ts';

function chunk(type: string, data: Uint8Array): Buffer {
	const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
	const out = Buffer.alloc(body.length + 8);
	out.writeUInt32BE(data.length, 0);
	body.copy(out, 4);
	out.writeUInt32BE(crc32(body), body.length + 4);
	return out;
}

export function encodePng(w: number, h: number, rgba: Uint8Array): Uint8Array {
	const ihdr = Buffer.alloc(13);
	ihdr.writeUInt32BE(w, 0);
	ihdr.writeUInt32BE(h, 4);
	ihdr[8] = 8; // bit depth
	ihdr[9] = 6; // RGBA
	const raw = Buffer.alloc(h * (w * 4 + 1));
	for (let y = 0; y < h; y++) {
		const at = y * (w * 4 + 1);
		raw[at] = 0; // filter: none
		raw.set(rgba.subarray(y * w * 4, (y + 1) * w * 4), at + 1);
	}
	return new Uint8Array(
		Buffer.concat([
			Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
			chunk('IHDR', ihdr),
			chunk('IDAT', deflateSync(raw)),
			chunk('IEND', new Uint8Array(0)),
		]),
	);
}

export function renderFrame(
	f: Frame,
	colours: Map<Slot, string>,
	scale: number,
): { w: number; h: number; rgba: Uint8Array } {
	const h = f.rows.length * scale;
	const w = (f.rows[0]?.length ?? 0) * scale;
	const rgba = new Uint8Array(w * h * 4);
	f.rows.forEach((row, sy) => {
		row.forEach((slot, sx) => {
			if (!slot) return;
			const hex = colours.get(slot);
			if (!hex) throw new Error(`no colour for slot ${slot}`);
			const n = Number.parseInt(hex.slice(1), 16);
			const px = [(n >> 16) & 255, (n >> 8) & 255, n & 255, 255];
			for (let y = sy * scale; y < (sy + 1) * scale; y++)
				for (let x = sx * scale; x < (sx + 1) * scale; x++)
					rgba.set(px, (y * w + x) * 4);
		});
	});
	return { w, h, rgba };
}
