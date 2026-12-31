import { type Layer, makeLayer } from './layer.ts';
import {
	LAYERS,
	type LayerName,
	type PlaceData,
	type PlaceMeta,
	type PlacePixels,
} from './place.ts';

export function unpackPlace(
	meta: PlaceMeta,
	data: PlaceData,
	bytes: Uint8Array,
): PlacePixels {
	if (bytes.length !== data.bytes)
		throw new RangeError(
			`place has ${bytes.length} bytes, expected ${data.bytes}`,
		);
	const layers = {} as Record<LayerName, Layer>;
	let at = 0;
	for (const name of LAYERS) {
		const { w, h } = meta.size[name];
		layers[name] = { w, h, px: bytes.slice(at, at + w * h) };
		at += w * h;
	}
	if (at !== bytes.length)
		throw new RangeError('place layers do not fill the file');
	return { layers, lights: makeLayer(meta.size.near.w, meta.size.near.h) };
}

export async function loadPlace(
	meta: PlaceMeta,
	data: PlaceData,
	url: string,
	get: (url: string) => Promise<Response> = (u) => fetch(u),
): Promise<PlacePixels | null> {
	try {
		if (typeof DecompressionStream === 'undefined') return null;
		const res = await get(url);
		if (!res.ok) return null;
		const packed = await res.arrayBuffer();
		const stream = new Blob([packed])
			.stream()
			.pipeThrough(new DecompressionStream('gzip'));
		const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
		return unpackPlace(meta, data, bytes);
	} catch {
		return null;
	}
}
