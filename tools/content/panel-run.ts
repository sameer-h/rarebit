import { readFileSync } from 'node:fs';
import { panelAdd, panelBriefOf, panelDrop, panelTopUp } from './commands.ts';

const args = process.argv.slice(2);
const added = args.includes('--added');
const [verb, prompt, number, file, ...rest] = args.filter(
	(a) => a !== '--added',
);
const usage = (): never => {
	console.error(
		'usage: node tools/content/panel-run.ts brief <prompt> <run> [--added] | add <prompt> <run> <file> [--added] | drop <prompt>',
	);
	return process.exit(1);
};
const run = Number(number);
let out: { lines: string[]; ok: boolean } | undefined;
if (prompt !== undefined) {
	if (verb === 'drop' && number === undefined && !added) {
		out = panelDrop('content', prompt);
	} else if (number !== undefined && Number.isInteger(run)) {
		if (verb === 'brief' && file === undefined) {
			out = panelBriefOf('content', prompt, run, added);
		} else if (verb === 'add' && file !== undefined && rest.length === 0) {
			const text = readFileSync(file, 'utf8');
			out = added
				? panelTopUp('content', prompt, run, text)
				: panelAdd('content', prompt, run, text);
		}
	}
}
if (out === undefined) usage();
for (const line of out?.lines ?? []) {
	if (out?.ok === true) console.log(line);
	else console.error(line);
}
if (out?.ok !== true) process.exit(1);
