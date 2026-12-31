import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
	existsSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import test, { after } from 'node:test';

// A stand-in for Chrome: it drains stdin, records its arguments, writes one byte to the screenshot path and prints $FAKE_DOM.
const FAKE = `#!/bin/sh
cat > /dev/null
printf '%s\\n' "$@" >> "$FAKE_LOG"
for a in "$@"; do
	case "$a" in
		--screenshot=*) [ -n "$FAKE_NO_IMAGE" ] || printf x > "\${a#--screenshot=}" ;;
	esac
done
printf '%s\\n' "$FAKE_DOM"
`;
const READY = '<body style="margin:0" data-overflow="0" data-ready="1">';

const dir = mkdtempSync(join(tmpdir(), 'shots-chrome-'));
const fake = join(dir, 'chrome');
writeFileSync(fake, FAKE, { mode: 0o755 });
let runs = 0;
const folders: string[] = [];
after(() => {
	for (const f of folders) rmSync(f, { recursive: true, force: true });
	rmSync(dir, { recursive: true, force: true });
});

function run(tsv: string, env: Record<string, string> = {}) {
	const log = join(dir, `log-${runs++}`);
	const r = spawnSync('sh', ['scripts/shots-chrome.sh'], {
		input: tsv,
		encoding: 'utf8',
		env: {
			...process.env,
			CHROME_BIN: fake,
			SHOTS_TMP: dir,
			FAKE_LOG: log,
			FAKE_DOM: READY,
			...env,
		},
	});
	const folder = r.stdout.match(/^shots: folder (.+)$/m)?.[1] ?? '';
	if (folder) folders.push(folder);
	return {
		status: r.status,
		out: r.stdout + r.stderr,
		args: existsSync(log) ? readFileSync(log, 'utf8') : '',
		folder,
	};
}

const row = (url: string, name: string, w = '390', h = '844', dpr = '2') =>
	`${w}\t${h}\t${dpr}\t${url}\t${name}\n`;
const ADDRESS =
	'http://127.0.0.1:4173/_shot.html?p=/gallery.html&w=390&h=844&a=';
const good = (anchor: string) => row(ADDRESS + anchor, `${anchor}.png`);

test('one picture per line, in a throwaway profile, fenced in', () => {
	const r = run(good('kit') + good('mock'));
	assert.equal(r.status, 0);
	assert.match(r.out, /shots ok: 2 images/);
	assert.ok(
		existsSync(join(r.folder, 'kit.png')) &&
			existsSync(join(r.folder, 'mock.png')),
	);
	assert.ok(!resolve(r.folder).startsWith(process.cwd() + sep));
	assert.ok(r.folder.startsWith(dir + sep));
	const args = r.args.split('\n');
	for (const a of [
		'--headless=new',
		'--disable-gpu',
		'--enable-unsafe-swiftshader',
		'--window-size=390,844',
		'--force-device-scale-factor=2',
		'--dump-dom',
		'--proxy-server=127.0.0.1:9',
		'--proxy-bypass-list=<-loopback>;127.0.0.1',
		'--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1',
		'--force-webrtc-ip-handling-policy=disable_non_proxied_udp',
		`--screenshot=${r.folder}/kit.png`,
		`${ADDRESS}mock`,
	])
		assert.ok(args.includes(a), a);
	assert.ok(!args.some((a) => a.includes('remote-debugging')));
	const profile = args
		.find((a) => a.startsWith('--user-data-dir='))
		?.slice('--user-data-dir='.length);
	assert.ok(profile && !existsSync(profile));
});

test('refuses any address that is not this machine', () => {
	for (const url of [
		'https://example.com/',
		'http://example.com/',
		'http://127.0.0.1:4173@example.com/',
		'http://127.0.0.1.example.com:80/',
		'http://127.0.0.1/',
		'http://127.0.0.1:4173',
		'http://localhost:4173/',
		'file:///etc/hosts',
	]) {
		const r = run(row(url, 'x.png'));
		assert.equal(r.status, 1, url);
		assert.match(r.out, /shots: refused: /);
		assert.equal(r.args, '', url);
		assert.ok(!r.folder || !existsSync(r.folder), url);
	}
});

test('refuses odd sizes, odd names and short lines', () => {
	const u = `${ADDRESS}kit`;
	for (const bad of [
		row(u, 'x.png', '390;x'),
		row(u, 'x.png', '390', ''),
		row(u, 'x.png', '390', '844', '2x'),
		row(u, '/tmp/x.png'),
		row(u, '../x.png'),
		row(u, 'a/b.png'),
		row(u, 'x.txt'),
		row(u, 'X.png'),
		row(u, '.x.png'),
		row(u, '-x.png'),
		row(u, 'x y.png'),
		row(u, 'x.png\textra'),
		'390\t844\n',
		'\n',
	]) {
		const r = run(bad);
		assert.equal(r.status, 1, bad);
		assert.match(r.out, /shots: refused: /);
		assert.equal(r.args, '', bad);
	}
});

test('never makes its folders under TMPDIR', () => {
	const ambient = mkdtempSync(join(dir, 'ambient-'));
	const told = run(good('kit'), { TMPDIR: ambient });
	assert.equal(told.status, 0);
	assert.ok(
		told.folder.startsWith(dir + sep) && !told.folder.startsWith(ambient + sep),
	);
	// With no SHOTS_TMP the base is the system's own; inside a sandbox that cannot be written, so the run may fail.
	const untold = run(good('kit'), { TMPDIR: ambient, SHOTS_TMP: '' });
	assert.ok(!untold.folder.startsWith(ambient + sep));
	assert.deepEqual(readdirSync(ambient), []);
});

test('uses the system tools, not whatever is first on PATH', () => {
	const planted = mkdtempSync(join(dir, 'planted-'));
	const marker = join(planted, 'ran');
	for (const tool of ['mktemp', 'getconf', 'rm', 'rmdir', 'tr'])
		writeFileSync(
			join(planted, tool),
			`#!/bin/sh\necho ${tool} >> "${marker}"\nexit 1\n`,
			{ mode: 0o755 },
		);
	// The second line is refused, which is the path that uses tr.
	const r = run(good('kit') + row('http://example.com/', 'x.png'), {
		PATH: `${planted}:${process.env.PATH}`,
	});
	assert.equal(r.status, 1);
	assert.match(r.out, /shots: refused: /);
	assert.ok(existsSync(join(r.folder, 'kit.png')));
	assert.ok(!existsSync(marker));
});

test('refuses a name used twice', () => {
	const r = run(good('kit') + good('kit'));
	assert.equal(r.status, 1);
	assert.equal(r.args.split('\n').filter((a) => a === '--dump-dom').length, 1);
});

test('prints a refused line without control characters', () => {
	const r = run(row('http://example.com/\u001b]0;title\u0007', 'x.png'));
	assert.equal(r.status, 1);
	assert.match(
		r.out,
		/shots: refused: 390\?844\?2\?http:\/\/example\.com\/\?\]0;title\?\?x\.png/,
	);
});

test('fails when the page never reports ready', () => {
	const r = run(good('kit'), {
		FAKE_DOM: '<body style="margin:0" data-overflow="0">',
	});
	assert.equal(r.status, 1);
	assert.match(r.out, /kit\.png did not report ready/);
});

test('reports sideways overflow, keeps going, and fails at the end', () => {
	const r = run(good('kit') + good('mock'), {
		FAKE_DOM: '<body data-overflow="12" data-ready="1">',
	});
	assert.equal(r.status, 1);
	assert.equal(r.out.match(/overflows sideways by 12 px/g)?.length, 2);
	assert.match(r.out, /shots: 2 of 2 images overflow sideways/);
	assert.ok(existsSync(join(r.folder, 'mock.png')));
});

test('a huge or malformed overflow value cannot pass', () => {
	const huge = run(good('kit'), {
		FAKE_DOM: '<body data-overflow="99999999999999999999999" data-ready="1">',
	});
	assert.equal(huge.status, 1);
	assert.match(huge.out, /overflows sideways by 99999999999999999999999 px/);
	for (const dom of [
		'<body data-overflow="1e3" data-ready="1">',
		'<body data-overflow="" data-ready="1">',
		'<body data-ready="1">',
	]) {
		const r = run(good('kit'), { FAKE_DOM: dom });
		assert.equal(r.status, 1, dom);
		assert.match(r.out, /kit\.png reported a bad overflow value/);
	}
});

test('fails when no image was written', () => {
	const r = run(good('kit'), { FAKE_NO_IMAGE: '1' });
	assert.equal(r.status, 1);
	assert.match(r.out, /kit\.png was not written/);
	assert.ok(!existsSync(r.folder));
});

test('says so when Chrome is missing, and when there is nothing to read', () => {
	const missing = run(good('kit'), { CHROME_BIN: '/nonexistent/chrome' });
	assert.equal(missing.status, 1);
	assert.match(missing.out, /shots: Chrome not found at \/nonexistent\/chrome/);
	const empty = run('');
	assert.equal(empty.status, 1);
	assert.match(empty.out, /shots: no lines to read/);
});
