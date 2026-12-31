import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { inks, semantic } from '../../themes/rarebit/theme.ts';
import { contrastRatio, hexToOklab, mixHex } from '../../tools/theme/colour.ts';
import { paletteReport, tokenColours } from '../../tools/theme/css.ts';
import { parsePalette } from '../../tools/theme/pal.ts';
import { resolveStage } from '../../tools/theme/stages.ts';

const text = readFileSync('themes/rarebit/palette.pal', 'utf8');
const p = parsePalette(text, 'palette.pal');
const distinct = (m: Map<string, string>) => new Set(m.values()).size;
test('each stage shows the right number of colours', () => {
	for (const round of ['standard', 'hard'] as const) {
		assert.equal(distinct(resolveStage(p, 0, round)), 2);
		assert.equal(distinct(resolveStage(p, 1, round)), 4);
		assert.equal(distinct(resolveStage(p, 2, round)), 16);
		assert.equal(distinct(resolveStage(p, 3, round)), 20);
	}
});
test('spot values', () => {
	const s0 = resolveStage(p, 0, 'standard');
	assert.equal(s0.get('k2'), '#f4f0e3'); // override keeps lines visible
	assert.equal(s0.get('k1'), '#09100d');
	assert.equal(s0.get('b3'), '#f4f0e3');
	assert.equal(s0.get('r1'), '#09100d');
	const h0 = resolveStage(p, 0, 'hard');
	assert.equal(h0.get('k5'), '#f5a420');
	assert.equal(h0.get('b7'), '#f5a420');
	const s1 = resolveStage(p, 1, 'standard');
	assert.equal(s1.get('k3'), '#8b998d');
	assert.equal(s1.get('k4'), '#f4f0e3');
	assert.equal(s1.get('b1'), '#8b998d');
	assert.equal(s1.get('b5'), '#f4f0e3');
	assert.equal(s1.get('b8'), '#f4f0e3');
	const h1 = resolveStage(p, 1, 'hard');
	assert.equal(h1.get('k2'), '#935a11');
	assert.equal(h1.get('k3'), '#f5a420');
	assert.equal(h1.get('k5'), '#fdd990');
	const s2 = resolveStage(p, 2, 'standard');
	assert.equal(s2.get('r1'), '#f26a90');
	assert.equal(s2.get('a3'), '#f5a420');
	assert.equal(s2.get('b4'), '#62c4ef');
});
test('contrast rules hold at every stage in both rounds', () => {
	for (const r of paletteReport(p, semantic, inks))
		for (const pair of r.pairs)
			assert.ok(
				pair.ratio >= pair.min,
				`stage ${r.stage} ${r.round} ${pair.name}: ${pair.ratio.toFixed(2)} < ${pair.min}`,
			);
});
test('level colours get lighter from 1 to 8, and a lit light never equals the background', () => {
	const full = resolveStage(p, 3, 'standard');
	const L = [1, 2, 3, 4, 5, 6, 7, 8].map(
		(i) => hexToOklab(full.get(`b${i}`) as string).L,
	);
	for (let i = 1; i < 8; i++)
		assert.ok((L[i] as number) > (L[i - 1] as number));
	for (const stage of [0, 1, 2, 3] as const)
		for (const round of ['standard', 'hard'] as const) {
			const m = resolveStage(p, stage, round);
			for (let i = 1; i <= 8; i++) assert.notEqual(m.get(`b${i}`), m.get('k0'));
		}
});

// The scanline strength: the share of --bg in the .crt rule of the overlay.
function scanlineStrength(): number {
	const css = readFileSync('src/ui/fx.css', 'utf8').replace(
		/\/\*[\s\S]*?\*\//g,
		'',
	);
	const rule = css.match(/(?:^|\})\s*\.crt\s*\{([^}]*)\}/)?.[1];
	assert.ok(rule, '.crt rule found in src/ui/fx.css');
	const pct = rule.match(/var\(--bg\)\s+(\d+(?:\.\d+)?)%/)?.[1];
	assert.ok(pct, 'scanline percentage of --bg found in .crt');
	return Number(pct) / 100;
}
test('dim text stays above 4.5:1 on scanline rows', () => {
	const s = scanlineStrength();
	for (const stage of [0, 1, 2, 3] as const)
		for (const round of ['standard', 'hard'] as const) {
			const shown = tokenColours(p, semantic, inks, stage, round);
			const token = (t: string) => shown.get(t) as string;
			const bg = token('bg');
			const dim = mixHex(token('dim'), bg, s);
			const panel = mixHex(token('panel'), bg, s);
			for (const [name, under] of [
				['bg', bg],
				['panel', panel],
			] as const) {
				const ratio = contrastRatio(dim, under);
				assert.ok(
					ratio >= 4.5,
					`stage ${stage} ${round} dim/${name} on scanline rows: ${ratio.toFixed(2)} < 4.5`,
				);
			}
		}
});

test('the hard round is all amber at stages 0 and 1, and amber only in its accent from stage 2', () => {
	const full = resolveStage(p, 3, 'hard');
	const amber = new Set(['a1', 'a2', 'a3'].map((s) => full.get(s)));
	const dark = full.get('k0');
	for (const stage of [0, 1] as const)
		for (const hex of resolveStage(p, stage, 'hard').values())
			assert.ok(hex === dark || amber.has(hex), `stage ${stage}: ${hex}`);
	for (const stage of [2, 3] as const)
		assert.deepEqual(
			[...resolveStage(p, stage, 'hard')],
			[...resolveStage(p, stage, 'standard')],
		);
	const differs = Object.entries(semantic)
		.filter(([, slot]) => slot.standard !== slot.hard)
		.map(([token, slot]) => [token, slot.hard]);
	assert.deepEqual(differs, [['accent', 'a2']]);
});

test('neighbouring lights differ by at least 0.07 in OKLab', () => {
	const full = resolveStage(p, 3, 'standard');
	const lab = [1, 2, 3, 4, 5, 6, 7, 8].map((i) =>
		hexToOklab(full.get(`b${i}`) as string),
	);
	for (let i = 1; i < 8; i++) {
		const x = lab[i - 1];
		const y = lab[i];
		assert.ok(x && y);
		const d = Math.hypot(y.L - x.L, y.a - x.a, y.b - x.b);
		assert.ok(d >= 0.07, `lights ${i} and ${i + 1}: ${d.toFixed(3)}`);
	}
});

test('a question, its helper text and a typed answer are told apart at every stage in both rounds', () => {
	for (const stage of [0, 1, 2, 3] as const)
		for (const round of ['standard', 'hard'] as const) {
			const shown = tokenColours(p, semantic, inks, stage, round);
			const [fg, dim, accent] = ['fg', 'dim', 'accent'].map(
				(t) => shown.get(t) as string,
			) as [string, string, string];
			const apart = contrastRatio(fg, dim);
			assert.ok(
				apart >= 2.4,
				`stage ${stage} ${round}: the question and its help are only ${apart.toFixed(2)} apart`,
			);
			assert.notEqual(accent, dim);
			if (round === 'hard') assert.notEqual(accent, fg);
		}
});

test('text with too few colours to spare is one ink at two strengths, and only text', () => {
	const at = (stage: 0 | 1, round: 'standard' | 'hard') =>
		tokenColours(p, semantic, inks, stage, round);
	assert.equal(at(0, 'standard').get('dim'), '#96968d');
	assert.equal(at(0, 'standard').get('fg'), '#f4f0e3');
	assert.equal(at(0, 'hard').get('fg'), '#fdd990');
	assert.equal(at(0, 'hard').get('accent'), '#f5a420');
	assert.equal(at(0, 'hard').get('dim'), '#bf821c');
	assert.equal(at(1, 'hard').get('dim'), '#bf821c');
	assert.equal(at(1, 'standard').get('dim'), '#8b998d');
	assert.deepEqual([...new Set(inks.flatMap((i) => i.tokens))].sort(), [
		'bad',
		'dim',
		'fg',
	]);
	assert.throws(
		() =>
			tokenColours(
				p,
				semantic,
				[{ stage: 0, round: 'hard', tokens: ['dmi'], slot: 'a2', strength: 1 }],
				0,
				'hard',
			),
		/dmi/,
	);
	assert.throws(
		() =>
			tokenColours(
				p,
				semantic,
				[{ stage: 0, round: 'hard', tokens: ['dim'], slot: 'a9', strength: 1 }],
				0,
				'hard',
			),
		/a9/,
	);
});
