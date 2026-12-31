import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseSprite, type Sprite } from './spr.ts';

export function loadSprites(dir: string): Sprite[] {
	return readdirSync(dir)
		.filter((f) => f.endsWith('.spr'))
		.sort()
		.map((f) => parseSprite(readFileSync(join(dir, f), 'utf8'), join(dir, f)))
		.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
}
