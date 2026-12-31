import {
	type DailyPorts,
	type DailyRoot,
	dailyContent,
} from '../../content/daily.ts';
import type { ContentSource } from '../../ports/content.ts';

let root: DailyRoot = 'd';
let used = false;

export function readDailyFrom(next: DailyRoot): void {
	if (used) throw new Error('the game is already made');
	root = next;
}

export function gameContent(ports: DailyPorts): ContentSource {
	used = true;
	return dailyContent(ports, root);
}
