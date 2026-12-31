import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Round, Stage } from '../src/core/types.ts';
import { fieldsMeta } from '../themes/rarebit/places/fields/meta.ts';
import { paintFields } from '../themes/rarebit/places/fields/paint.ts';
import { fieldsPalette } from '../themes/rarebit/places/fields/palette.ts';
import { inks, semantic } from '../themes/rarebit/theme.ts';
import { iconSvg } from './icon.ts';
import { buildPlace, packPlace } from './scene/build.ts';
import { loadSprites } from './sprites/build.ts';
import { checkSprite } from './sprites/check.ts';
import { encodePng, renderFrame } from './sprites/png.ts';
import { spriteSheetSvg } from './sprites/svg.ts';
import { paletteCss, paletteReport } from './theme/css.ts';
import { parsePalette } from './theme/pal.ts';
import { resolveStage } from './theme/stages.ts';

export const generators: Array<() => void | Promise<void>> = [];

generators.push(() => {
	const palette = parsePalette(
		readFileSync(
			new URL('../themes/rarebit/palette.pal', import.meta.url),
			'utf8',
		),
		'themes/rarebit/palette.pal',
	);
	const out = new URL('../src/generated/', import.meta.url);
	writeFileSync(
		new URL('head.ts', out),
		`export const themeColour = ${JSON.stringify(palette.slots.get(semantic.bg?.standard ?? 'k0'))};\n`,
	);
	writeFileSync(
		new URL('palette.css', out),
		paletteCss(palette, semantic, inks),
	);
	writeFileSync(
		new URL('palette-report.json', out),
		`${JSON.stringify(paletteReport(palette, semantic, inks), null, '\t')}\n`,
	);
});

generators.push(() => {
	const palette = parsePalette(
		readFileSync(
			new URL('../themes/rarebit/palette.pal', import.meta.url),
			'utf8',
		),
		'themes/rarebit/palette.pal',
	);
	const sprites = loadSprites(
		fileURLToPath(new URL('../themes/rarebit/sprites/', import.meta.url)),
	);
	const problems = sprites.flatMap((s) => checkSprite(s, palette));
	if (problems.length > 0)
		throw new Error(`sprite checks failed:\n${problems.join('\n')}`);

	const atlas = Object.fromEntries(
		sprites.map((s) => [
			s.name,
			{
				w: s.w,
				h: s.h,
				anchor: s.anchor,
				frames: s.frames.map((f) => f.name),
				anims: s.anims,
			},
		]),
	);
	const out = new URL('../src/generated/', import.meta.url);
	writeFileSync(
		new URL('sprites.ts', out),
		`export const spriteSheet: string = ${JSON.stringify(spriteSheetSvg(sprites))};\n\nexport const atlas = ${JSON.stringify(atlas, null, '\t')} as const;\n`,
	);

	for (const stage of [0, 3] as Stage[]) {
		for (const round of ['standard', 'hard'] as Round[]) {
			const colours = resolveStage(palette, stage, round);
			const dir = new URL(
				`../.review/sprites/s${stage}-${round}/`,
				import.meta.url,
			);
			mkdirSync(dir, { recursive: true });
			for (const s of sprites)
				for (const f of s.frames) {
					const img = renderFrame(f, colours, 8);
					writeFileSync(
						new URL(`${s.name}-${f.name}.png`, dir),
						encodePng(img.w, img.h, img.rgba),
					);
				}
		}
	}
});

generators.push(() => {
	const palette = parsePalette(
		readFileSync(
			new URL('../themes/rarebit/palette.pal', import.meta.url),
			'utf8',
		),
		'themes/rarebit/palette.pal',
	);
	const built = buildPlace(
		palette.slots,
		fieldsPalette,
		fieldsMeta,
		paintFields,
	);
	const { bin, data } = packPlace(built);
	const out = new URL('../src/generated/places/', import.meta.url);
	mkdirSync(out, { recursive: true });
	writeFileSync(new URL('fields.bin', out), bin);
	writeFileSync(
		new URL('fields.ts', out),
		`import type { PlaceData } from '../../scene/place.ts';\n\nexport const fieldsData: PlaceData = ${JSON.stringify(data)};\n`,
	);
});

generators.push(async () => {
	const palette = parsePalette(
		readFileSync(
			new URL('../themes/rarebit/palette.pal', import.meta.url),
			'utf8',
		),
		'themes/rarebit/palette.pal',
	);
	const { sharePng } = await import('./scene/share.ts');
	const rabbit = loadSprites(
		fileURLToPath(new URL('../themes/rarebit/sprites/', import.meta.url)),
	).find((s) => s.name === 'rabbit');
	if (rabbit === undefined)
		throw new Error('themes/rarebit has no rabbit sprite');
	const out = new URL('../public/', import.meta.url);
	mkdirSync(out, { recursive: true });
	writeFileSync(new URL('favicon.svg', out), iconSvg(rabbit, palette.slots));
	writeFileSync(new URL('share.png', out), sharePng());
});

generators.push(() => {
	const sources = (
		JSON.parse(
			readFileSync(new URL('../content/sources.json', import.meta.url), 'utf8'),
		) as { name: string; url: string | null; licence: string }[]
	).map(({ name, url, licence }) => ({ name, url, licence }));
	writeFileSync(
		new URL('../src/generated/sources.ts', import.meta.url),
		`export const sources: { name: string; url: string | null; licence: string }[] = ${JSON.stringify(sources, null, '\t')};\n`,
	);
});

export async function runAll(): Promise<void> {
	mkdirSync(new URL('../src/generated/', import.meta.url), { recursive: true });
	for (const g of generators) await g();
}

if (import.meta.main) {
	await runAll();
}
