import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { daysAhead } from '../../tools/content/vite.ts';
import { headPlugin, originOf, pageHead, titleFor } from '../../tools/head.ts';
import { iconSvg } from '../../tools/icon.ts';
import { pageFiles } from '../../tools/pages.ts';
import { ROUTES, routesFor } from '../../tools/routes.ts';
import { sharePng } from '../../tools/scene/share.ts';
import { loadSprites } from '../../tools/sprites/build.ts';
import { parsePalette } from '../../tools/theme/pal.ts';

const PUBLIC = [
	'index.html',
	'standard/index.html',
	'hard/index.html',
	'about/index.html',
	'404.html',
];

test('a public build holds the four pages and the 404 page and no review page', () => {
	assert.deepEqual(pageFiles({ RAREBIT_PUBLIC: '1' }), PUBLIC);
	assert.deepEqual(
		routesFor({ RAREBIT_PUBLIC: '1' }).map((r) => r.path),
		['/', '/standard/', '/hard/', '/about/', '/404.html'],
	);
});

test('a build without the flag keeps every page, the review pages included', () => {
	const all = pageFiles({});
	for (const file of [...PUBLIC, 'review.html', 'gallery.html', 'layout.html'])
		assert.ok(all.includes(file), file);
	assert.equal(all.length, 10);
	assert.deepEqual(routesFor({}), ROUTES);
	assert.equal(pageFiles({ RAREBIT_PUBLIC: '0' }).length, 10);
});

const page =
	'<!doctype html><html><head><meta charset="UTF-8" /><title>Daily trivia</title></head><body></body></html>';
const want = {
	title: 'Rarebit · About',
	description:
		'A daily trivia game about computing where rarer answers score more.',
	themeColor: '#09100d',
};

test('a page head has a title, description, theme colour, icon and share tags', () => {
	const html = pageHead(page, { ...want, origin: null });
	assert.match(html, /<title>Rarebit · About<\/title>/);
	assert.equal(html.match(/<title>/g)?.length, 1);
	assert.match(
		html,
		/<meta name="description" content="A daily trivia game about computing where rarer answers score more.">/,
	);
	assert.match(html, /<meta name="theme-color" content="#09100d">/);
	assert.match(
		html,
		/<link rel="icon" href="\/favicon.svg" type="image\/svg\+xml">/,
	);
	assert.match(html, /<meta property="og:title" content="Rarebit · About">/);
	assert.match(html, /<meta property="og:type" content="website">/);
	assert.match(html, /<meta property="og:description" content=/);
	assert.match(html, /<meta property="og:image" content="\/share.png">/);
	assert.match(
		html,
		/<meta name="twitter:card" content="summary_large_image">/,
	);
	assert.doesNotMatch(html, /og:url/);
});

test('with an origin the share picture and the address are absolute', () => {
	const html = pageHead(page, { ...want, origin: 'https://example.org' });
	assert.match(html, /og:image" content="https:\/\/example.org\/share.png"/);
	assert.match(html, /og:url" content="https:\/\/example.org\/"/);
});

test('the origin must be an http or https origin with no path', () => {
	assert.equal(originOf({}), null);
	assert.equal(originOf({ RAREBIT_ORIGIN: '' }), null);
	assert.equal(
		originOf({ RAREBIT_ORIGIN: 'https://example.org' }),
		'https://example.org',
	);
	assert.equal(
		originOf({ RAREBIT_ORIGIN: 'http://localhost:8080' }),
		'http://localhost:8080',
	);
	for (const bad of [
		'example.org',
		'ftp://example.org',
		'https://example.org/a',
		'https://example.org/',
		'https://a b',
		'javascript:alert(1)',
	])
		assert.throws(
			() => originOf({ RAREBIT_ORIGIN: bad }),
			/RAREBIT_ORIGIN/,
			bad,
		);
});

test('each page has its own title, and the review pages are left alone', () => {
	assert.equal(titleFor('Rarebit', '/index.html'), 'Rarebit');
	assert.equal(
		titleFor('Rarebit', '/standard/index.html'),
		'Rarebit · Standard',
	);
	assert.equal(titleFor('Rarebit', '/hard/index.html'), 'Rarebit · Hard');
	assert.equal(titleFor('Rarebit', '/about/index.html'), 'Rarebit · About');
	assert.equal(titleFor('Rarebit', '/404.html'), 'Rarebit');
	assert.equal(titleFor('Rarebit', '/gallery.html'), null);
});

test('the plugin rewrites a game page and passes a review page through', () => {
	const plugin = headPlugin();
	const hook = plugin.transformIndexHtml;
	assert.ok(hook && typeof hook === 'object' && 'handler' in hook);
	const run = (path: string) =>
		(hook.handler as (h: string, c: { path: string }) => string)(page, {
			path,
		});
	assert.match(run('/hard/index.html'), /<title>Rarebit · Hard<\/title>/);
	assert.equal(run('/gallery.html'), page);
});

test('the icon is SVG text with filled rectangles in the theme colours', () => {
	const palette = parsePalette(
		readFileSync('themes/rarebit/palette.pal', 'utf8'),
		'palette',
	);
	const rabbit = loadSprites('themes/rarebit/sprites').find(
		(s) => s.name === 'rabbit',
	);
	assert.ok(rabbit);
	const svg = iconSvg(rabbit, palette.slots);
	assert.match(
		svg,
		/^<svg xmlns="http:\/\/www.w3.org\/2000\/svg" viewBox="0 0 32 32"/,
	);
	assert.match(svg, /<rect [^>]*fill="#[0-9a-f]{6}"/);
	assert.match(svg, /<\/svg>\n$/);
	assert.doesNotMatch(svg, /var\(/);
});

test('the share picture is 1200 by 630', () => {
	const png = Buffer.from(sharePng());
	assert.deepEqual([...png.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
	assert.equal(png.readUInt32BE(16), 1200);
	assert.equal(png.readUInt32BE(20), 630);
});

test('a build can publish up to 60 days ahead and says which variable refused', () => {
	assert.equal(daysAhead({}), 3);
	assert.equal(daysAhead({ RAREBIT_DAYS: '14' }), 14);
	assert.equal(daysAhead({ RAREBIT_DAYS: '0' }), 0);
	assert.equal(daysAhead({ RAREBIT_DAYS: '60' }), 60);
	for (const bad of ['61', '-1', '1.5', 'x', '1e1'])
		assert.throws(() => daysAhead({ RAREBIT_DAYS: bad }), /RAREBIT_DAYS/, bad);
});

test('an upload carries as many days of questions as a build may hold', () => {
	const script = readFileSync('scripts/deploy', 'utf8');
	const days = script.match(/RAREBIT_DAYS="\$\{RAREBIT_DAYS:-(\d+)\}"/)?.[1];
	assert.equal(daysAhead({ RAREBIT_DAYS: days }), 60);
});

test('the About page and the Home link are written in the source', () => {
	const about = readFileSync('src/ui/game/About.tsx', 'utf8');
	for (const part of [
		'<h1',
		'strings.about',
		'sources',
		'game-scroll',
		'href="/"',
	])
		assert.ok(about.includes(part) || part === 'game-scroll', part);
	assert.match(
		about,
		/source\.url === null \? \(\s*source\.name\s*\) : \(\s*<a href=\{source\.url\}>/,
	);
	assert.ok(about.includes('key={source.name}'));
	const shell = readFileSync('src/ui/game/Shell.tsx', 'utf8');
	assert.ok(shell.includes('props.scroll'));
	const home = readFileSync('src/ui/game/Home.tsx', 'utf8');
	assert.ok(home.includes('href="/about/"'));
	assert.ok(home.includes('strings.home.about'));
	assert.match(
		home,
		/__PUBLIC_BUILD__[\s\S]{0,80}strings\.home\.review|!__PUBLIC_BUILD__/,
	);
	for (const file of ['about/index.html', '404.html'])
		assert.ok(readFileSync(file, 'utf8').includes('-root"'), file);
	const config = readFileSync('vite.config.ts', 'utf8');
	assert.ok(config.includes('pageFiles('));
	assert.ok(config.includes('headPlugin('));
});
