import { mark } from './commands.ts';

const [set, ...ids] = process.argv.slice(2);
if (set === undefined || ids.length === 0) {
	console.error('usage: node tools/content/mark.ts <set> <id…|--all>');
	process.exit(1);
}
const out = mark('content', set, ids, new Date().toISOString().slice(0, 10));
for (const line of out.lines) console.log(line);
if (!out.ok) process.exit(1);
