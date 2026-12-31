import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

function walk(dir: string, ext: RegExp): string[] {
	const out: string[] = [];
	for (const e of readdirSync(dir, { withFileTypes: true })) {
		const p = join(dir, e.name);
		if (p === 'src/generated') continue;
		if (e.isDirectory()) out.push(...walk(p, ext));
		else if (ext.test(e.name)) out.push(p);
	}
	return out;
}
function cssFiles(): [string, string][] {
	return walk('src', /\.css$/).map((f) => [f, readFileSync(f, 'utf8')]);
}
function sourceFiles(dirs: string[]): [string, string][] {
	return dirs
		.flatMap((d) => walk(d, /\.(ts|tsx|css)$/))
		.map((f) => [f, readFileSync(f, 'utf8')]);
}

test('the scans find the files they guard', () => {
	const css = cssFiles().map(([f]) => f);
	assert.ok(css.includes('src/ui/kit.css'));
	assert.ok(css.includes('src/ui/fx.css'));
	assert.ok(css.includes('src/ui/game/game.css'));
	const src = sourceFiles(['src', 'tools']).map(([f]) => f);
	assert.ok(src.includes('src/ui/px.ts'));
	assert.ok(src.includes('tools/generate.ts'));
});
test('no colour literals, rounding, blur, gradients or transparency outside the effects layer', () => {
	for (const [file, css] of cssFiles()) {
		assert.doesNotMatch(css, /#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/, file);
		if (!file.endsWith('fx.css'))
			assert.doesNotMatch(
				css,
				/border-radius|blur\(|gradient\(|\bopacity\s*:/,
				file,
			);
	}
});
test('lengths are multiples of the pixel unit', () => {
	for (const [file, css] of cssFiles())
		assert.doesNotMatch(
			css.replace(/\/\*[\s\S]*?\*\//g, ''),
			/\b[1-9]\d*(\.\d+)?(px|rem|em|ch|ex|lh|pt|pc|cm|mm|in)\b/,
			file,
		);
});
test('identity stays in the theme', () => {
	for (const [file, text] of sourceFiles(['src', 'tools'])) {
		assert.doesNotMatch(text, /Rarebit/, file);
		if (!['src/theme.ts', 'tools/generate.ts'].includes(file))
			assert.doesNotMatch(text, /themes\/rarebit/, file);
	}
});

function cssRules(css: string): [string, string][] {
	return [
		...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g),
	].map((m) => [(m[1] ?? '').trim(), m[2] ?? '']);
}

// The top-level comma-separated arguments of the first `fn(...)` in `css`.
function gradientArgs(css: string, fn: string): string[] {
	const start = css.indexOf(`${fn}(`);
	assert.ok(start >= 0, `${fn} found`);
	const args: string[] = [];
	let depth = 0;
	let cur = '';
	for (const ch of css.slice(start + fn.length + 1)) {
		if (ch === '(') depth++;
		if (ch === ')' && depth-- === 0) break;
		if (ch === ',' && depth === 0) {
			args.push(cur);
			cur = '';
		} else cur += ch;
	}
	args.push(cur);
	return args;
}

test('the CRT layer above content only draws scanlines', () => {
	const rules = cssRules(readFileSync('src/ui/fx.css', 'utf8'));
	const crt = rules.find(([sel]) => sel === '.crt');
	assert.ok(crt, '.crt rule exists');
	assert.doesNotMatch(crt[1], /radial-gradient/);
	assert.deepEqual(
		rules.filter(([, body]) => /linear-gradient/.test(body)).map(([s]) => s),
		['.crt'],
	);
});

test('the lighter centre sits behind content', () => {
	const rules = cssRules(readFileSync('src/ui/fx.css', 'utf8'));
	const glow = rules.find(([sel]) => sel === '.crt-glow');
	assert.ok(glow, '.crt-glow rule exists');
	assert.match(glow[1], /z-index:\s*-\d+/);
	assert.doesNotMatch(glow[1], /transparent/);
	const args = gradientArgs(glow[1], 'radial-gradient');
	assert.match(
		args[0] ?? '',
		/closest-side/,
		'the last stop lands on the edges',
	);
	assert.match((args.at(-1) ?? '').trim(), /^var\(--bg\)(\s+100%)?$/);
	assert.deepEqual(
		rules.filter(([, body]) => /radial-gradient/.test(body)).map(([s]) => s),
		['.crt-glow'],
	);
});

function lastValue(
	rules: [string, string][],
	cls: string,
	prop: string,
): string | undefined {
	const ends = new RegExp(`\\.${cls}$`);
	const values = rules
		.filter(([sel]) => sel.split(',').some((s) => ends.test(s.trim())))
		.flatMap(([, body]) =>
			[...body.matchAll(/([\w-]+)\s*:\s*([^;]+);/g)]
				.filter((m) => m[1] === prop)
				.map((m) => (m[2] ?? '').replace(/\s+/g, ' ')),
		);
	return values.at(-1);
}

test('helper text is smaller and dimmer than the text it explains', () => {
	const rules = cssRules(readFileSync('src/ui/game/game.css', 'utf8'));
	for (const cls of [
		'game-where',
		'game-help',
		'game-note',
		'game-about',
		'game-could',
		'game-sum-note',
		'game-said',
		'game-card__line',
	]) {
		assert.equal(lastValue(rules, cls, 'color'), 'var(--dim)', cls);
		assert.equal(
			lastValue(rules, cls, 'font-size'),
			'calc(var(--fine) * 11)',
			cls,
		);
	}
	assert.equal(lastValue(rules, 'game-note--ask', 'color'), 'var(--accent)');
	for (const cls of ['game-prompt', 'game-result', 'game-h2']) {
		assert.notEqual(lastValue(rules, cls, 'color'), 'var(--dim)', cls);
		assert.equal(lastValue(rules, cls, 'font-size'), undefined, cls);
	}
});

test('the answer box is a box of its own, and what is typed in it has its own colour', () => {
	const rules = cssRules(readFileSync('src/ui/kit.css', 'utf8'));
	assert.equal(lastValue(rules, 'px-input', 'background'), 'var(--bg)');
	assert.equal(
		lastValue(rules, 'px-input', 'box-shadow'),
		'inset 0 0 0 calc(var(--px) * 1) var(--accent)',
	);
	assert.equal(
		lastValue(rules, 'px-input__glyph', 'background'),
		'var(--accent)',
	);
	assert.equal(lastValue(rules, 'px-input__glyph', 'color'), 'var(--bg)');
	assert.equal(lastValue(rules, 'px-input__field', 'color'), 'var(--accent)');
	assert.ok(
		rules.some(
			([sel, body]) =>
				sel === '.px-input:focus-within' && /outline:[^;]*--accent/.test(body),
		),
		'the box shows when it is the one being typed in',
	);
});
