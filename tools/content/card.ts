import { card, cardArgs } from './commands.ts';

const args = cardArgs(process.argv.slice(2));
if (args === null) {
	console.error('usage: node tools/content/card.ts <prompt> [--all]');
	process.exit(1);
}
const out = card('content', args.prompt, args.all);
for (const line of out.lines) console.log(line);
if (!out.ok) process.exit(1);
