import { fmt } from './commands.ts';

const names = process.argv.slice(2);
const out = fmt('content', names.length === 0 ? undefined : names);
for (const line of out.lines) console.log(line);
if (!out.ok) process.exit(1);
