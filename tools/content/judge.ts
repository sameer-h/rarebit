import { judge, judgePinned } from './commands.ts';

const args = process.argv.slice(2);
const [prompt, ...rest] = args;
const atZero = rest.includes('--at-zero');
const pinned = rest.includes('--pinned');
const inputs = rest.filter((arg) => arg !== '--at-zero' && arg !== '--pinned');
const wrong = pinned ? atZero || inputs.length > 0 : inputs.length === 0;
if (prompt === undefined || wrong) {
	console.error(
		'usage: node tools/content/judge.ts <prompt> [--at-zero] <input…> | --pinned',
	);
	console.error(
		'without --at-zero each line is what a player gets while time remains; with it, what the round records when the clock reaches zero',
	);
	process.exit(1);
}
const out = pinned
	? judgePinned('content', prompt, `tests/content/pinned/${prompt}.json`)
	: judge('content', prompt, inputs, atZero);
for (const line of out.lines) console.log(line);
if (!out.ok) process.exit(1);
