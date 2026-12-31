import { membersOf } from '../pack.ts';
import { type Prompt, TRACKS, type Tree } from '../types.ts';
import type { Found } from './sets.ts';

const ROUNDS = ['standard', 'hard'] as const;

export function dayProblems(tree: Tree): Found[] {
	const found: Found[] = [];
	const days = (tree.days?.batches ?? []).flatMap((batch, b) =>
		batch.days.map((day, i) => ({ day, at: `batches[${b}].days[${i}]` })),
	);
	const placed = new Map<string, string>();
	days.forEach(({ day, at }) => {
		const add = (message: string) => found.push({ at, message });
		const named = [...day.standard, ...day.hard];
		const seen = new Set<string>();
		for (const id of new Set(named)) {
			const other = placed.get(id);
			if (other === undefined) placed.set(id, day.id);
			else add(`${id} is in the day ${other} already`);
		}
		for (const id of named) {
			if (named.indexOf(id) !== named.lastIndexOf(id) && !seen.has(id)) {
				add(`${id} is named twice in the day`);
			}
			seen.add(id);
		}
		const chosen: Prompt[] = [];
		for (const round of ROUNDS) {
			const here: Prompt[] = [];
			for (const id of day[round]) {
				const prompt = tree.prompts.find((p) => p.id === id);
				if (
					prompt === undefined ||
					prompt.status !== 'ready' ||
					prompt.round !== round
				) {
					add(`${id} is not a ready ${round} prompt`);
				} else {
					here.push(prompt);
				}
			}
			for (const track of TRACKS[round]) {
				const on = here.filter((p) => p.track === track).length;
				if (on === 0) add(`no ${round} prompt on track ${track}`);
				if (on > 1) add(`${on} ${round} prompts on track ${track}`);
			}
			const big = here.filter((p) => membersOf(tree, p).length > 400);
			if (new Set(big.map((p) => p.id)).size > 1) {
				add(`more than one ${round} prompt of over 400 members`);
			}
			for (const p of here) {
				if (!chosen.some((c) => c.id === p.id)) chosen.push(p);
			}
		}
		chosen.forEach((a, x) => {
			for (const b of chosen.slice(x + 1)) {
				if (a.set === b.set) {
					add(`${a.id} and ${b.id} are on the same set, ${a.set}`);
					continue;
				}
				const first = new Set(membersOf(tree, a).map((m) => m.id));
				const other = membersOf(tree, b).map((m) => m.id);
				const shared = other.filter((id) => first.has(id)).length;
				const smaller = Math.min(first.size, other.length);
				if (smaller > 0 && shared * 100 > 10 * smaller) {
					add(
						`${a.id} and ${b.id} share ${Math.round((100 * shared) / smaller)}% of the smaller one's members`,
					);
				}
			}
		});
	});
	return found;
}
