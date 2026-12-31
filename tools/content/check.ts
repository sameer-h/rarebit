import { checkArgs, checkCommand } from './commands.ts';

const args = checkArgs(process.argv.slice(2));
if (args.verb === 'usage') {
	console.error('usage: node tools/content/check.ts [dir] [--only <name…>]');
	process.exit(1);
}
const out = checkCommand(args.dir, args.only);
for (const line of out.lines) console.log(line);
if (!out.ok) process.exitCode = 1;
