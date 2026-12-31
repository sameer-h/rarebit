import {
	constants,
	copyFileSync,
	mkdirSync,
	readdirSync,
	rmSync,
	statSync,
} from 'node:fs';
import { join } from 'node:path';

const isPicture = (name: string) => name.endsWith('.png');

export function collect(from: string, to: string): number {
	if (!statSync(from).isDirectory()) throw new Error(`${from} is not a folder`);
	const found = readdirSync(from, { withFileTypes: true }).filter(
		(e) => e.isFile() && isPicture(e.name),
	);
	mkdirSync(to, { recursive: true });
	for (const name of readdirSync(to).filter(isPicture)) rmSync(join(to, name));
	for (const e of found)
		copyFileSync(join(from, e.name), join(to, e.name), constants.COPYFILE_EXCL);
	return found.length;
}
