import type { Palette } from '../theme/pal.ts';
import type { Sprite } from './spr.ts';

export function checkSprite(s: Sprite, p: Palette): string[] {
	const out: string[] = [];
	const used = new Set<string>();
	for (const f of s.frames)
		for (const row of f.rows) for (const slot of row) if (slot) used.add(slot);
	for (const slot of used)
		if (!p.slots.has(slot))
			out.push(`sprite ${s.name}: unknown palette slot ${slot}`);
	if (used.size > 8)
		out.push(`sprite ${s.name}: uses ${used.size}, more than 8 colours`);
	const [ax, ay] = s.anchor;
	if (ax >= s.w || ay >= s.h)
		out.push(
			`sprite ${s.name}: anchor ${ax},${ay} is outside the ${s.w}x${s.h} sprite`,
		);
	return out;
}
