import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { PAGES, PROFILES, shotList, toTsv } from '../../tools/shots-list.ts';

test('six profiles, ten pages, 27 anchors: 162 page shots and the renderer check', () => {
	assert.deepEqual(
		PROFILES.map((p) => [p.name, p.dpr, p.width, p.height]),
		[
			['desktop-1x', 1, 1280, 720],
			['laptop-125', 1.25, 1536, 864],
			['phone-2x', 2, 390, 844],
			['android-2625', 2.625, 412, 915],
			['phone-3x', 3, 393, 852],
			['phone-320', 2, 320, 568],
		],
	);
	assert.deepEqual(PAGES, [
		{
			name: 'gallery',
			path: '/gallery.html',
			anchors: [
				'palette',
				'type',
				'kit',
				'mock',
				'sprites',
				'controls',
				'mock-0-standard',
				'mock-0-hard',
				'mock-1-standard',
				'mock-1-hard',
				'mock-2-standard',
				'mock-2-hard',
				'mock-3-standard',
				'mock-3-hard',
			],
		},
		{
			name: 'audition',
			path: '/audition.html',
			anchors: [
				'audition',
				'aud-groove',
				'aud-tempo',
				'aud-reward',
				'aud-feedback',
			],
		},
		{ name: 'home', path: '/?pictures=1', anchors: ['game'] },
		{ name: 'standard', path: '/standard/?pictures=1', anchors: ['game'] },
		{ name: 'hard', path: '/hard/?pictures=1', anchors: ['game'] },
		{ name: 'review', path: '/review.html', anchors: ['review'] },
		{
			name: 'world',
			path: '/world.html?pictures=1',
			anchors: ['world'],
		},
		{
			name: 'layout-typing',
			path: '/layout.html?state=typing&keyboard=336&pictures=1',
			anchors: ['layout'],
		},
		{
			name: 'layout-notes',
			path: '/layout.html?state=notes&keyboard=336&pictures=1',
			anchors: ['layout'],
		},
		{
			name: 'layout-reveal',
			path: '/layout.html?state=reveal&keyboard=336&pictures=1',
			anchors: ['layout'],
		},
	]);
	const shots = shotList('http://127.0.0.1:4173');
	assert.equal(shots.length, 163);
	assert.equal(new Set(shots.map((s) => s.name)).size, 163);
	assert.deepEqual(shots[0], {
		url: 'http://127.0.0.1:4173/_shot.html?p=/gallery.html&w=1280&h=720&a=palette',
		name: 'desktop-1x-gallery-palette.png',
		width: 1280,
		height: 720,
		dpr: 1,
	});
	assert.equal(shots[121]?.name, 'phone-3x-gallery-mock-3-hard.png');
	assert.equal(shots[126]?.name, 'phone-3x-audition-aud-feedback.png');
	assert.equal(shots[127]?.name, 'phone-3x-home-game.png');
	assert.equal(shots[153]?.name, 'phone-320-audition-aud-feedback.png');
	assert.deepEqual(shots[154], {
		url: 'http://127.0.0.1:4173/_shot.html?p=/%3Fpictures%3D1&w=320&h=568&a=game',
		name: 'phone-320-home-game.png',
		width: 320,
		height: 568,
		dpr: 2,
	});
	assert.equal(shots[155]?.name, 'phone-320-standard-game.png');
	assert.equal(shots[156]?.name, 'phone-320-hard-game.png');
	assert.equal(shots[157]?.name, 'phone-320-review-review.png');
	assert.equal(shots[158]?.name, 'phone-320-world-world.png');
	assert.equal(shots[159]?.name, 'phone-320-layout-typing-layout.png');
	assert.equal(shots[160]?.name, 'phone-320-layout-notes-layout.png');
	assert.equal(shots[161]?.name, 'phone-320-layout-reveal-layout.png');
	assert.deepEqual(shots[162], {
		url: 'http://127.0.0.1:4173/world.html?check=1',
		name: 'desktop-1x-world-check.png',
		width: 1280,
		height: 720,
		dpr: 1,
	});
	const byName = (name: string) => shots.find((s) => s.name === name)?.url;
	assert.equal(
		byName('desktop-1x-world-world.png'),
		'http://127.0.0.1:4173/_shot.html?p=/world.html%3Fpictures%3D1&w=1280&h=720&a=world',
	);
	assert.equal(
		byName('desktop-1x-standard-game.png'),
		'http://127.0.0.1:4173/_shot.html?p=/standard/%3Fpictures%3D1&w=1280&h=720&a=game',
	);
	assert.equal(
		byName('desktop-1x-hard-game.png'),
		'http://127.0.0.1:4173/_shot.html?p=/hard/%3Fpictures%3D1&w=1280&h=720&a=game',
	);
	assert.equal(
		byName('desktop-1x-review-review.png'),
		'http://127.0.0.1:4173/_shot.html?p=/review.html&w=1280&h=720&a=review',
	);
	assert.equal(
		byName('phone-3x-layout-typing-layout.png'),
		'http://127.0.0.1:4173/_shot.html?p=/layout.html%3Fstate%3Dtyping%26keyboard%3D336%26pictures%3D1&w=393&h=852&a=layout',
	);
	for (const s of shots) assert.match(s.name, /^[a-z0-9][a-z0-9-]*\.png$/);
});

test('TSV has one line per shot with five tab-separated fields', () => {
	const tsv = toTsv(shotList('http://127.0.0.1:4173'));
	assert.ok(tsv.endsWith('\n'));
	const lines = tsv.trimEnd().split('\n');
	assert.equal(lines.length, 163);
	assert.equal(
		lines.at(-1),
		'1280\t720\t1\thttp://127.0.0.1:4173/world.html?check=1\tdesktop-1x-world-check.png',
	);
	assert.equal(
		lines[0],
		'1280\t720\t1\thttp://127.0.0.1:4173/_shot.html?p=/gallery.html&w=1280&h=720&a=palette\tdesktop-1x-gallery-palette.png',
	);
	assert.equal(
		lines[81],
		'412\t915\t2.625\thttp://127.0.0.1:4173/_shot.html?p=/gallery.html&w=412&h=915&a=palette\tandroid-2625-gallery-palette.png',
	);
	for (const line of lines) assert.equal(line.split('\t').length, 5);
});

test('every anchor exists on the gallery page', () => {
	const src = readFileSync('src/dev/gallery/Gallery.tsx', 'utf8');
	for (const a of ['palette', 'type', 'kit', 'mock', 'sprites', 'controls'])
		assert.ok(src.includes(`<Section id="${a}"`), a);
	assert.ok(src.includes(['id={`mock-$', '{s}-$', '{r}`}'].join('')));
});

test('every anchor exists on the audition page', () => {
	const dir = 'src/dev/audition';
	const src = readdirSync(dir)
		.map((f) => readFileSync(`${dir}/${f}`, 'utf8'))
		.join('\n');
	for (const id of [
		'audition',
		'aud-groove',
		'aud-tempo',
		'aud-reward',
		'aud-feedback',
	])
		assert.ok(src.includes(`id="${id}"`), id);
});

test('the frame page only frames pages of its own server', () => {
	const html = readFileSync('tools/shot-frame.html', 'utf8');
	for (const part of ['dataset.ready', 'dataset.overflow', 'fonts.ready'])
		assert.ok(html.includes(part), part);
	const script = html.match(/<script>([\s\S]*?)<\/script>/)?.[1] ?? '';
	// Runs the page's own script against stand-ins and returns the address it frames.
	const framed = (p: string | null) => {
		const base = 'http://127.0.0.1:4173/_shot.html';
		const frame = { src: '', width: '', height: '', style: { cssText: '' } };
		const search = p === null ? '?a=kit' : `?a=kit&p=${p}`;
		runInNewContext(script, {
			location: {
				search,
				href: base + search,
				origin: 'http://127.0.0.1:4173',
			},
			document: {
				createElement: () => frame,
				body: { append() {}, dataset: {} },
			},
			setInterval: () => 0,
			clearInterval: () => {},
			URL,
			URLSearchParams,
		});
		return frame.src;
	};
	assert.equal(framed('/audition.html'), 'http://127.0.0.1:4173/audition.html');
	for (const p of [
		null,
		'',
		'/%09/example.com',
		'//example.com',
		'/%5Cexample.com',
		'https://example.com/',
		'http://127.0.0.1:4174/',
		'javascript:alert(1)',
		'data:text/html,x',
	])
		assert.equal(framed(p), 'http://127.0.0.1:4173/gallery.html', String(p));
});

test('no file under tools names src/dev', () => {
	const walk = (dir: string): string[] =>
		readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
			entry.isDirectory()
				? walk(`${dir}/${entry.name}`)
				: [`${dir}/${entry.name}`],
		);
	for (const file of walk('tools'))
		assert.ok(!readFileSync(file, 'utf8').includes('src/dev/'), file);
});
