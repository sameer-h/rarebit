import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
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

const { meta, data, url } = scene.place;
const pixels = unpackPlace(
	meta,
	data,
	new Uint8Array(gunzipSync(readFileSync(fileURLToPath(url)))),
);
const world = worldOf(meta, data, pixels);

const prints: Record<string, string> = {};
mkdirSync('.review/scene', { recursive: true });
for (const moment of MOMENTS) {
	const model = createModel({
		meta,
		actor: scene.actor,
		lantern: world.lantern,
		vw: moment.vw,
		vh: moment.vh,
	});
	const builder = createFrameBuilder(world, scene, moment.vw, moment.vh);
	if (moment.poleAt !== undefined)
		builder.focus(moment.poleAt, moment.above ?? 0);
	moment.play(model);
	const rgba = renderFrame(
		world,
		builder.build(model),
		new Uint8Array(moment.vw * moment.vh * 4),
	);
	prints[moment.name] = createHash('sha256').update(rgba).digest('hex');
	writeFileSync(
		`.review/scene/${moment.name}.png`,
		encodePng(moment.vw, moment.vh, rgba),
	);
}
if (process.argv.includes('--record'))
	writeFileSync(
		'tests/fixtures/scene/frames.json',
		`${JSON.stringify(prints, null, '\t')}\n`,
	);
console.log(`${MOMENTS.length} pictures in .review/scene`);
