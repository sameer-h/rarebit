import { type ChildProcess, spawn } from 'node:child_process';
import { createServer } from 'node:net';

function freePort(): Promise<number> {
	return new Promise((resolve, reject) => {
		const s = createServer();
		s.once('error', reject);
		s.listen(0, '127.0.0.1', () => {
			const addr = s.address();
			const port = typeof addr === 'object' && addr ? addr.port : 0;
			s.close(() => resolve(port));
		});
	});
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function waitUp(base: string, child: ChildProcess): Promise<void> {
	const deadline = Date.now() + 10_000;
	while (Date.now() < deadline) {
		if (child.exitCode !== null) throw new Error('preview server exited early');
		try {
			if ((await fetch(`${base}/`)).status === 200) return;
		} catch {
			// not listening yet
		}
		await sleep(150);
	}
	throw new Error('preview server did not answer 200 within 10 s');
}

// Serves dist/ with `vite preview` on a free port; resolves once it answers.
export async function servePreview(): Promise<{
	base: string;
	stop: () => void;
}> {
	const port = await freePort();
	const base = `http://127.0.0.1:${port}`;
	const child = spawn(
		process.execPath,
		[
			'node_modules/vite/bin/vite.js',
			'preview',
			'--host',
			'127.0.0.1',
			'--port',
			String(port),
			'--strictPort',
		],
		{ stdio: ['ignore', 'ignore', 'inherit'] },
	);
	const stop = () => {
		child.kill();
	};
	try {
		await waitUp(base, child);
	} catch (e) {
		stop();
		throw e;
	}
	return { base, stop };
}
