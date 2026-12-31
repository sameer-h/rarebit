import { spawn, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync } from 'node:fs';
import { servePreview } from './serve.ts';
import { collect } from './shots-collect.ts';
import { shotList, toTsv } from './shots-list.ts';

const USAGE =
	'usage: node tools/shots.ts [--serve [real] | --list <baseUrl> | --collect <dir>]';
const DEST = '.review/shots';
const args = process.argv.slice(2);

function usage(): never {
	console.error(USAGE);
	process.exit(1);
}

function prepare(content: 'test' | 'real' = 'test') {
	if (content === 'real' && !existsSync('content/days.json')) {
		console.error('shots: --serve real needs content/days.json');
		process.exit(1);
	}
	const build = spawnSync('npm', ['run', 'build'], {
		stdio: 'inherit',
		env: { ...process.env, RAREBIT_CONTENT: content },
	});
	if (build.status !== 0) process.exit(build.status ?? 1);
	copyFileSync('tools/shot-frame.html', 'dist/_shot.html');
}

if (args[0] === '--list') {
	const [, baseUrl] = args;
	if (args.length !== 2 || !baseUrl) usage();
	process.stdout.write(toTsv(shotList(baseUrl)));
} else if (args[0] === '--collect') {
	const [, dir] = args;
	if (args.length !== 2 || !dir) usage();
	try {
		console.log(`shots: ${collect(dir, DEST)} images in ${DEST}`);
	} catch (e) {
		console.error(`shots: cannot collect from ${dir}: ${(e as Error).message}`);
		process.exit(1);
	}
} else if (args[0] === '--serve') {
	if (args.length > 2 || (args.length === 2 && args[1] !== 'real')) usage();
	prepare(args[1] === 'real' ? 'real' : 'test');
	const server = await servePreview();
	const stop = () => {
		server.stop();
		process.exit(0);
	};
	process.on('SIGINT', stop);
	process.on('SIGTERM', stop);
	console.log(`serving ${server.base}`);
	setInterval(() => {}, 1 << 30);
} else if (args.length === 0) {
	prepare();
	const server = await servePreview();
	try {
		const script = spawn('sh', ['scripts/shots-chrome.sh'], {
			stdio: ['pipe', 'pipe', 'inherit'],
		});
		let shown = '';
		script.stdout.on('data', (chunk: Buffer) => {
			process.stdout.write(chunk);
			shown += chunk.toString();
		});
		const status = new Promise<number>((resolve) => {
			script.on('error', (e) => {
				console.error(
					`shots: cannot start scripts/shots-chrome.sh: ${e.message}`,
				);
				resolve(1);
			});
			script.on('close', (code) => resolve(code ?? 1));
		});
		script.stdin.on('error', () => {});
		script.stdin.end(toTsv(shotList(server.base)));
		process.exitCode = await status;
		const folder = shown.match(/^shots: folder (.+)$/m)?.[1];
		if (folder) {
			try {
				console.log(`shots: ${collect(folder, DEST)} images in ${DEST}`);
			} catch (e) {
				console.error(`shots: cannot collect: ${(e as Error).message}`);
				process.exitCode ||= 1;
			}
		}
	} finally {
		server.stop();
	}
} else usage();
