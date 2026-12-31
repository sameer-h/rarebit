import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { createFrameBuilder } from '../../src/scene/frame.ts';
import { unpackPlace } from '../../src/scene/load.ts';
import { createModel } from '../../src/scene/model.ts';
import { MOMENTS } from '../../src/scene/moments.ts';
import { worldOf } from '../../src/scene/place.ts';
import { renderFrame } from '../../src/scene/reference.ts';
import { scene } from '../../src/theme.ts';
import { encodePng } from '../sprites/png.ts';

const VW = 600;
const VH = 315;

export function sharePng(): Uint8Array {
	const moment = MOMENTS.find((m) => m.name === 'home');
	if (moment === undefined) throw new Error('the scene has no home moment');
	const { meta, data, url } = scene.place;
	const pixels = unpackPlace(
		meta,
		data,
		new Uint8Array(gunzipSync(readFileSync(fileURLToPath(url)))),
	);
	const world = worldOf(meta, data, pixels);
	const model = createModel({
		meta,
		actor: scene.actor,
		lantern: world.lantern,
		vw: VW,
		vh: VH,
	});
	const builder = createFrameBuilder(world, scene, VW, VH);
	moment.play(model);
	const small = renderFrame(
		world,
		builder.build(model),
		new Uint8Array(VW * VH * 4),
	);
	const big = new Uint8Array(VW * VH * 16);
	for (let y = 0; y < VH * 2; y++)
		for (let x = 0; x < VW * 2; x++) {
			const from = ((y >> 1) * VW + (x >> 1)) * 4;
			big.set(small.subarray(from, from + 4), (y * VW * 2 + x) * 4);
		}
	return encodePng(VW * 2, VH * 2, big);
}
