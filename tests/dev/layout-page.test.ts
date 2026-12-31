import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { reviewPages } from '../../src/pages.ts';
import { ROUTES } from '../../tools/routes.ts';
import { PAGES, shotList } from '../../tools/shots-list.ts';

test('the layout page is built, routed, listed and photographed in three states', () => {
	assert.ok(
		ROUTES.some(
			(r) => r.path === '/layout.html' && r.marker === 'id="layout-root"',
		),
	);
	assert.ok(reviewPages.some((p) => p.path === '/layout.html'));
	assert.deepEqual(
		PAGES.filter((p) => p.name.startsWith('layout-')).map((p) => [
			p.name,
			p.path,
			p.anchors,
		]),
		['typing', 'notes', 'reveal'].map((s) => [
			`layout-${s}`,
			`/layout.html?state=${s}&keyboard=336&pictures=1`,
			['layout'],
		]),
	);
	assert.equal(shotList('http://127.0.0.1:4173').length, 163);
	assert.match(readFileSync('tools/pages.ts', 'utf8'), /'layout\.html'/);
});

test('the play panel keeps a phone keyboard open, and the layout page reports the 45% rule', () => {
	const panel = readFileSync('src/ui/game/PlayPanel.tsx', 'utf8');
	for (const part of [
		'LightRow',
		'TimerBar',
		'PromptInput',
		'folded',
		'strings.play',
		'aria-live="polite"',
	])
		assert.ok(panel.includes(part), part);
	assert.ok(!panel.includes('disabled') && !panel.includes('readOnly'));
	assert.ok(
		panel.indexOf('<Sprite') > panel.indexOf('onNext}'),
		'the rabbit comes last',
	);
	const report = readFileSync('src/ui/game/report.ts', 'utf8');
	for (const part of ['game-panel', 'scrollWidth', 'getBoundingClientRect'])
		assert.ok(report.includes(part), part);
	const band = readFileSync('src/ui/game/useBand.ts', 'utf8');
	for (const part of [
		'visualViewport',
		"'scroll'",
		'ResizeObserver',
		'bandOf(',
		'visibleBottom(',
	])
		assert.ok(band.includes(part), part);
	const page = readFileSync('src/dev/layout/Layout.tsx', 'utf8');
	for (const part of [
		'4500',
		'0.45',
		'dataset.overflow',
		'dataset.ready',
		'pageFlags(',
		'useBand(',
		'drawing === false',
		'useWide(',
		'sideways(',
	])
		assert.ok(page.includes(part), part);
	assert.ok(
		readFileSync('src/dev/layout/main.tsx', 'utf8').includes('dataset.report'),
	);
	assert.doesNotMatch(readFileSync('src/ui/game/game.css', 'utf8'), /@media/);
	const pickerCss = readFileSync('src/dev/layout/layout.css', 'utf8');
	for (const part of ['.layout-picker--wide', 'flex-wrap: nowrap'])
		assert.ok(pickerCss.includes(part), part);
	assert.ok(page.includes('layout-picker--wide'));
});
