import { readFileSync } from 'node:fs';
import { sim, simAdd, simArgs, simBriefOf, simCounts } from './commands.ts';

const asked = simArgs(process.argv.slice(2));
let out: { lines: string[]; ok: boolean };
if (asked.verb === 'judge') out = sim('content', asked.prompt);
else if (asked.verb === 'counts') out = simCounts('content', asked.prompt);
else if (asked.verb === 'brief') out = simBriefOf('content', asked.prompt);
else if (asked.verb === 'add') {
	out = simAdd('content', asked.prompt, readFileSync(asked.file, 'utf8'));
} else {
	console.error(
		'usage: node tools/content/sim.ts <prompt> | <prompt> --counts | brief <prompt> | add <prompt> <file>',
	);
	process.exit(1);
}
for (const line of out.lines) console.log(line);
if (!out.ok) process.exit(1);
