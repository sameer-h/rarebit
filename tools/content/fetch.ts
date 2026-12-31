import { fetchCommand, fetchUsage, isFetchCommand } from './commands.ts';
import { nodeHttp } from './http.ts';

const [command = '', ...args] = process.argv.slice(2);
function usage(): never {
	console.error(
		`usage: node --use-env-proxy tools/content/fetch.ts <command> <arguments…>\nCommands:\n${fetchUsage()
			.map((c) => `  ${c}`)
			.join('\n')}`,
	);
	process.exit(1);
}
if (!isFetchCommand(command)) usage();
const result = await fetchCommand(nodeHttp(), command, args);
if (result === undefined) usage();
if (result.error !== null) {
	console.error(result.error);
	process.exit(1);
}
if (typeof result.out === 'string') process.stdout.write(`${result.out}\n`);
else console.log(JSON.stringify(result.out, null, '\t'));
