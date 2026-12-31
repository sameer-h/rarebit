import { signals } from './commands.ts';
import { nodeHttp } from './http.ts';

const [set, ...rest] = process.argv.slice(2);
if (set === undefined || rest.length > 0) {
	console.error('usage: node --use-env-proxy tools/content/signals.ts <set>');
	process.exit(1);
}
const out = await signals(
	'content',
	set,
	nodeHttp(),
	new Date().toISOString().slice(0, 10),
	(ms) => new Promise((resolve) => setTimeout(resolve, ms)),
);
for (const line of out.lines) console.log(line);
if (!out.ok) process.exit(1);
