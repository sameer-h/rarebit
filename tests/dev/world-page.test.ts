import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { reviewPages } from '../../src/pages.ts';
import { ROUTES } from '../../tools/routes.ts';
import { PAGES } from '../../tools/shots-list.ts';

test('the world page is built, routed and linked from the home page', () => {
	assert.deepEqual(
		ROUTES.map((r) => r.path),
		[
			'/',
			'/standard/',
			'/hard/',
			'/about/',
			'/404.html',
			'/review.html',
			'/gallery.html',
			'/audition.html',
			'/world.html',
			'/layout.html',
		],
	);
	assert.ok(
		ROUTES.some(
			(r) => r.path === '/world.html' && r.marker === 'id="world-root"',
		),
	);
	assert.deepEqual(reviewPages[2], {
		path: '/world.html',
		title: 'World',
		about: 'The fields, the night and the rabbit, with buttons to score bits.',
	});
	assert.match(readFileSync('tools/pages.ts', 'utf8'), /'world\.html'/);
	assert.match(readFileSync('world.html', 'utf8'), /id="world-root"/);
});
test('the check mode reports through the two attributes the picture script reads', () => {
	const src =
		readFileSync('src/dev/world/check.ts', 'utf8') +
		readFileSync('src/dev/world/main.tsx', 'utf8');
	for (const part of [
		'dataset.overflow',
		'dataset.ready',
		'MOMENTS',
		'renderFrame',
		'.read(',
		'999999',
		'lightsDirty',
		'WEBGL_lose_context',
	])
		assert.ok(src.includes(part), part);
});
test('the canvas is decoration, follows the window and the reduced-motion setting, and rests while the tab is hidden', () => {
	const src = readFileSync('src/scene/SceneCanvas.tsx', 'utf8');
	for (const part of [
		'aria-hidden="true"',
		'devicePixelRatio',
		'visibilitychange',
		'prefers-reduced-motion',
		'mountScene(',
		'loadPlace(',
		'createRenderer(',
		'hidden',
		'dppx',
	])
		assert.ok(src.includes(part), part);
	const logic = readFileSync('src/scene/canvas.ts', 'utf8');
	for (const part of ['createLoop(', 'guardedDraw('])
		assert.ok(logic.includes(part), part);
	const world = readFileSync('src/dev/world/World.tsx', 'utf8');
	const imports = world.match(/^import [^;]*;/gm) ?? [];
	assert.equal(imports.filter((line) => /\bwindowView\b/.test(line)).length, 1);
	assert.doesNotMatch(world, /function windowView/);
	const css = readFileSync('src/scene/scene.css', 'utf8');
	assert.match(css, /position:\s*fixed/);
	assert.match(css, /z-index:\s*-1/);
	assert.match(css, /image-rendering:\s*pixelated/);
});
test('the world page is photographed, and offers every control', () => {
	assert.deepEqual(
		PAGES.map((p) => p.name),
		[
			'gallery',
			'audition',
			'home',
			'standard',
			'hard',
			'review',
			'world',
			'layout-typing',
			'layout-notes',
			'layout-reveal',
		],
	);
	assert.deepEqual(PAGES[6], {
		name: 'world',
		path: '/world.html?pictures=1',
		anchors: ['world'],
	});
	const src = readFileSync('src/dev/world/World.tsx', 'utf8');
	for (const part of [
		'id="world"',
		'<SceneCanvas',
		'.begin(',
		'.answer(',
		'.finish()',
		'.restore(',
		'.home()',
		'LightRow',
		'onFrame',
		'Reduced motion',
		'Hide panel',
		'Show panel',
		'keyAction(',
	])
		assert.ok(src.includes(part), part);
	assert.ok(!src.includes('preventDefault'));
});
test('the world page keeps its panel clear of the rabbit: a column on the right when wide, a low horizon when narrow', () => {
	const src = readFileSync('src/dev/world/World.tsx', 'utf8');
	for (const part of ['world--wide', 'useWide(', 'poleAt', 'above'])
		assert.ok(src.includes(part), part);
	const wide = readFileSync('src/ui/game/useWide.ts', 'utf8');
	for (const part of ['innerWidth >= 700', "addEventListener('resize'"])
		assert.ok(wide.includes(part), part);
	const css = readFileSync('src/dev/world/world.css', 'utf8');
	assert.match(css, /\.world--wide/);
	assert.match(css, /max-width:\s*calc\(var\(--px\) \* 212\)/);
	assert.match(css, /margin-left:\s*auto/);
	assert.doesNotMatch(css, /@media/);
});
test('pictures mode takes the scene its frames from a timer and the frame page waits for a page that checks itself', () => {
	const canvas = readFileSync('src/scene/SceneCanvas.tsx', 'utf8');
	for (const part of ['setTimeout(', "'timer'"])
		assert.ok(canvas.includes(part), part);
	for (const file of ['src/dev/world/World.tsx']) {
		const src = readFileSync(file, 'utf8');
		for (const part of ['pageFlags(', 'frames='])
			assert.ok(src.includes(part), `${file} ${part}`);
	}
	const frame = readFileSync('tools/shot-frame.html', 'utf8');
	for (const part of ['dataset.report', 'dataset.ready', 'dataset.overflow'])
		assert.ok(frame.includes(part), part);
});

test('the world page keeps its heading and status lines inside panels and returns focus after hiding', () => {
	const src = readFileSync('src/dev/world/World.tsx', 'utf8');
	const outside = src.slice(0, src.indexOf('<Panel'));
	assert.ok(src.includes('<Panel'));
	assert.ok(!outside.includes('<h1'), 'an h1 outside a Panel');
	assert.ok(src.includes('.focus()'));
});
