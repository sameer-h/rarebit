import { levels, levelsList, levelsTry } from './commands.ts';
import { SIGNALS, type SignalName } from './types.ts';

const [prompt, ...rest] = process.argv.slice(2);
const list = rest.length === 1 && rest[0] === '--list';
const signal = rest.length === 2 && rest[0] === '--try' ? rest[1] : undefined;
const known = (name: string | undefined): name is SignalName =>
	SIGNALS.some((s) => s === name);
if (
	prompt === undefined ||
	prompt.startsWith('--') ||
	(rest.length > 0 && !list && !known(signal))
) {
	console.error(
		'usage: node tools/content/levels.ts <prompt> [--list | --try <signal>]',
	);
	process.exit(1);
}
const out = list
	? levelsList('content', prompt)
	: known(signal)
		? levelsTry('content', prompt, signal)
		: levels('content', prompt);
for (const line of out.lines) console.log(line);
if (!out.ok) process.exit(1);
