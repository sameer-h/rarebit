import { review } from './commands.ts';
import { nodeHttp } from './http.ts';

const [set, ...rest] = process.argv.slice(2);
if (set === undefined || rest.length > 0) {
	console.error('usage: node --use-env-proxy tools/content/review.ts <set>');
	process.exit(1);
}
const out = await review('content', set, nodeHttp());
for (const line of out.lines) console.log(line);
if (!out.ok) process.exit(1);
