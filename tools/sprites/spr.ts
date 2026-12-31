import type { Slot } from '../theme/pal.ts';

export interface Frame {
	name: string;
	rows: (Slot | null)[][];
}
export interface Sprite {
	name: string;
	w: number;
	h: number;
	anchor: [number, number];
	frames: Frame[];
	anims: Record<string, { frame: string; ms: number }[]>;
}

const NAME = /^[a-z0-9-]+$/;
const SLOT = /^[a-z][0-9]$/;

export function parseSprite(text: string, file = 'sprite'): Sprite {
	let line = 0;
	const fail = (msg: string, at = line): never => {
		throw new Error(`${file}:${at}: ${msg}`);
	};
	let name: string | undefined;
	let size: [number, number] | undefined;
	let anchor: [number, number] | undefined;
	const frames: Frame[] = [];
	const anims: Sprite['anims'] = {};
	const animLines: Record<string, number> = {};
	// The frame whose rows are still being read, and the line it began on.
	let open: { frame: Frame; at: number } | undefined;

	const closeFrame = (): void => {
		if (!open || !size) return;
		if (open.frame.rows.length < size[1])
			fail(
				`frame ${open.frame.name} has ${open.frame.rows.length} rows, expected ${size[1]} rows`,
				open.at,
			);
		open = undefined;
	};

	for (const raw of text.split('\n')) {
		line++;
		const t = raw.trim();
		if (t === '' || t.startsWith('#')) continue;

		if (open && size && open.frame.rows.length < size[1]) {
			if (t.length !== size[0] * 2)
				fail(`row has ${t.length / 2} tokens, expected ${size[0]}`);
			const row: (Slot | null)[] = [];
			for (let i = 0; i < t.length; i += 2) {
				const tok = t.slice(i, i + 2);
				if (tok === '..') row.push(null);
				else if (SLOT.test(tok)) row.push(tok);
				else fail(`bad token "${tok}" at column ${i / 2 + 1}`);
			}
			open.frame.rows.push(row);
			continue;
		}

		const [word = '', ...args] = t.split(/\s+/);
		if (word === 'sprite') {
			const n = args[0] ?? '';
			if (args.length !== 1 || !NAME.test(n)) fail(`bad sprite name "${n}"`);
			name = n;
		} else if (word === 'size') {
			const m = /^(\d+)x(\d+)$/.exec(args[0] ?? '');
			if (args.length !== 1 || !m) fail('size must look like 16x16');
			size = [Number(m?.[1]), Number(m?.[2])];
			if (size[0] < 1 || size[1] < 1) fail('size must be at least 1x1');
		} else if (word === 'anchor') {
			const m = /^(\d+),(\d+)$/.exec(args[0] ?? '');
			if (args.length !== 1 || !m) fail('anchor must look like 4,7');
			anchor = [Number(m?.[1]), Number(m?.[2])];
		} else if (word === 'frame') {
			closeFrame();
			const n = args[0] ?? '';
			if (args.length !== 1 || !NAME.test(n)) fail(`bad frame name "${n}"`);
			if (!size) fail('frame before size');
			if (frames.some((f) => f.name === n)) fail(`duplicate frame "${n}"`);
			const frame: Frame = { name: n, rows: [] };
			frames.push(frame);
			open = { frame, at: line };
		} else if (word === 'anim') {
			closeFrame();
			const n = args[0] ?? '';
			if (!NAME.test(n) || args.length < 2) fail('anim needs a name and steps');
			if (n in anims) fail(`duplicate anim "${n}"`);
			anims[n] = args.slice(1).map((step) => {
				const m = /^([a-z0-9-]+):(\d+)$/.exec(step);
				if (!m) return fail(`bad anim step "${step}"`);
				const ms = Number(m[2]);
				if (ms < 60 || ms > 2000)
					fail(`hold ${ms} ms in "${step}" is outside 60-2000 ms`);
				return { frame: m[1] as string, ms };
			});
			animLines[n] = line;
		} else if (open && size) {
			fail(`unexpected "${t}" (frame ${open.frame.name} has too many rows)`);
		} else {
			fail(`unknown line "${t}"`);
		}
	}
	line++;
	closeFrame();

	if (name === undefined) fail('missing "sprite" line', 1);
	if (!size) fail('missing "size" line', 1);
	if (!anchor) fail('missing "anchor" line', 1);
	if (frames.length === 0) fail('no frames', 1);
	for (const [n, steps] of Object.entries(anims))
		for (const s of steps)
			if (!frames.some((f) => f.name === s.frame))
				fail(
					`anim ${n} names unknown frame "${s.frame}"`,
					animLines[n] as number,
				);

	return {
		name: name as string,
		w: (size as [number, number])[0],
		h: (size as [number, number])[1],
		anchor: anchor as [number, number],
		frames,
		anims,
	};
}
