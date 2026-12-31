import { isDeepStrictEqual } from 'node:util';
import { CompileError } from '../../../src/core/match/compile.ts';
import {
	fingerprint,
	membersOf,
	type Packed,
	packPrompt,
	ratingOf,
} from '../pack.ts';
import { panelProblems } from '../panel.ts';
import { sameComposite, TARGETS } from '../rarity.ts';
import {
	type Prompt,
	type RarityRow,
	type Tree,
	WHOLE_CHECK_TRACKS,
} from '../types.ts';
import { type NameIndex, shownName } from './names.ts';
import type { Found } from './sets.ts';

const EPS = 1e-9;
export const TYPEABLE = 20;

export function shortestName(entity: {
	label: string;
	aliases: string[];
}): number {
	return Math.min(
		...[entity.label, ...entity.aliases].map((n) => Array.from(n).length),
	);
}

const percent = (x: number) => Math.round(x * 100);
const placed = (row: RarityRow) => (row.level === 8 ? row.auto : row.level);

export function panelStatus(
	tree: Tree,
	prompt: Prompt,
): { revision: number | null; problems: string[] } | null {
	const panel = tree.panels.find((p) => p.prompt === prompt.id);
	if (panel === undefined) return null;
	const ids = membersOf(tree, prompt).map((m) => m.id);
	return {
		revision: panel.revision === prompt.revision ? null : panel.revision,
		problems: panelProblems(panel, ids),
	};
}

export function currentLevels(
	tree: Tree,
	prompt: Prompt,
): { found: Found[]; rows: RarityRow[] | null } {
	const rating = ratingOf(tree, prompt);
	const found: Found[] = rating.problems.map((message) => ({
		at: '',
		message,
	}));
	const status = panelStatus(tree, prompt);
	if (status !== null) {
		for (const message of status.problems) {
			found.push({ at: '', message });
		}
		if (status.revision !== null) {
			found.push({
				at: '',
				message: `the panel is for revision ${status.revision}, not ${prompt.revision}`,
			});
		}
	}
	if (found.length > 0) return { found, rows: null };
	const file = tree.rarity.find((r) => r.prompt === prompt.id);
	if (
		file === undefined ||
		file.revision !== prompt.revision ||
		!isDeepStrictEqual(file.answers, rating.rows)
	) {
		return {
			found: [
				{
					at: '',
					message: `levels are out of date: run node tools/content/levels.ts ${prompt.id}`,
				},
			],
			rows: null,
		};
	}
	return { found: [], rows: file.answers };
}

export function packProblems(
	tree: Tree,
	prompt: Prompt,
	current: RarityRow[] | null,
): { found: Found[]; packed: Packed | null } {
	let levels: Map<string, number> | undefined;
	if (current === null) {
		const rating = ratingOf(tree, prompt);
		levels =
			rating.problems.length === 0
				? new Map(rating.rows.map((r) => [r.id, r.level]))
				: new Map(membersOf(tree, prompt).map((m) => [m.id, 1]));
	}
	try {
		return { found: [], packed: packPrompt(tree, prompt, levels) };
	} catch (error) {
		if (!(error instanceof CompileError)) throw error;
		return {
			found: error.problems.map((message) => ({ at: '', message })),
			packed: null,
		};
	}
}

export function emptyTopOnTie(
	rows: RarityRow[],
): { size: number; level: 5 | 6 } | null {
	if (rows.length < 40) return null;
	const last = rows.at(-1);
	if (last === undefined || (last.auto !== 5 && last.auto !== 6)) return null;
	const level = last.auto;
	if (rows.some((r) => placed(r) > level)) return null;
	let size = 1;
	while (
		sameComposite(rows.at(-1 - size)?.composite ?? Number.NaN, last.composite)
	)
		size++;
	return size >= 2 ? { size, level } : null;
}

export function levelProblems(
	tree: Tree,
	prompt: Prompt,
	rows: RarityRow[],
): Found[] {
	const found: Found[] = [];
	const n = rows.length;
	const byId = new Map(rows.map((r) => [r.id, r]));
	const members = new Map(membersOf(tree, prompt).map((m) => [m.id, m]));
	if (prompt.eggs.length < 1 || prompt.eggs.length > 3) {
		found.push({
			at: 'eggs',
			message: `a prompt needs 1 to 3 eggs, has ${prompt.eggs.length}`,
		});
	}
	prompt.eggs.forEach((id, i) => {
		const row = byId.get(id);
		if (row === undefined) return;
		if (row.auto < 5 || row.auto > 7) {
			found.push({
				at: `eggs[${i}]`,
				message: `${id} is an egg on level ${row.auto}; an egg must be on level 5, 6 or 7`,
			});
		}
		const member = members.get(id);
		const size = member === undefined ? 0 : shortestName(member);
		if (size > TYPEABLE) {
			found.push({
				at: `eggs[${i}]`,
				message: `${id} cannot be typed in 20 characters: its shortest name has ${size}`,
			});
		}
	});
	prompt.overrides.forEach((o, i) => {
		const row = byId.get(o.id);
		if (row !== undefined && Math.abs(o.level - row.auto) > 2) {
			found.push({
				at: `overrides[${i}]`,
				message: `${o.id} moves from level ${row.auto} to ${o.level}, more than 2`,
			});
		}
	});
	const own: number[] = [0, 0, 0, 0, 0, 0, 0];
	const now: number[] = [0, 0, 0, 0, 0, 0, 0];
	const count: number[] = [0, 0, 0, 0, 0, 0, 0];
	for (const row of rows) {
		const a = row.auto - 1;
		const p = placed(row) - 1;
		if (a >= 0 && a < 7) own[a] = (own[a] ?? 0) + row.share;
		if (p >= 0 && p < 7) {
			now[p] = (now[p] ?? 0) + row.share;
			count[p] = (count[p] ?? 0) + 1;
		}
	}
	if (n >= 40) {
		const tieLevel = emptyTopOnTie(rows)?.level ?? 7;
		count.forEach((c, i) => {
			if (c === 0 && i + 1 <= tieLevel) {
				found.push({ at: '', message: `no answer on level ${i + 1}` });
			}
		});
		TARGETS.forEach((t, i) => {
			const shareNow = now[i] ?? 0;
			const shareOwn = own[i] ?? 0;
			if (
				Math.abs(shareNow - t) >
				Math.max(0.25 * t, Math.abs(shareOwn - t)) + EPS
			) {
				found.push({
					at: '',
					message: `share of players on level ${i + 1} is ${percent(shareNow)}%, target ${percent(t)}%`,
				});
			}
		});
	}
	if (n >= 40 && n <= 150) {
		const one = rows.filter((r) => r.level === 1).length;
		if (one * 100 < 2 * n || one * 100 > 15 * n) {
			found.push({
				at: '',
				message: `level 1 holds ${percent(one / n)}% of the answers, between 2% and 15% is allowed`,
			});
		}
		const high = (count[5] ?? 0) + (count[6] ?? 0);
		const formula = rows.filter((r) => r.auto === 6 || r.auto === 7).length;
		if (high * 100 > Math.max(30 * n, formula * 100)) {
			found.push({
				at: '',
				message: `levels 6 and 7 hold ${percent(high / n)}% of the answers, at most 30% is allowed`,
			});
		}
	}
	return found;
}

export function markProblems(
	tree: Tree,
	prompt: Prompt,
	rows: RarityRow[],
): Found[] {
	const file = tree.checks.find((c) => c.set === prompt.set);
	if (file === undefined) {
		return [{ at: '', message: `no checked file for set ${prompt.set}` }];
	}
	const byId = new Map(rows.map((r) => [r.id, r]));
	const found: Found[] = [];
	const marked = (id: string, mark: string) =>
		Object.hasOwn(file.checked, id) && file.checked[id] === mark;
	for (const entity of membersOf(tree, prompt)) {
		if (!Object.hasOwn(prompt.shown, entity.id)) continue;
		const key = `${entity.id}@${prompt.id}`;
		if (marked(key, fingerprint(entity, prompt.shown[entity.id]))) continue;
		found.push({
			at: key,
			message: `${entity.id} as shown on ${prompt.id} ${
				Object.hasOwn(file.checked, key)
					? 'changed after its fact check'
					: 'has no fact check'
			}`,
		});
	}
	const everyone = WHOLE_CHECK_TRACKS.includes(prompt.track);
	let others = 0;
	let othersMarked = 0;
	for (const entity of membersOf(tree, prompt)) {
		const row = byId.get(entity.id);
		if (row === undefined) continue;
		const ok = marked(entity.id, fingerprint(entity));
		const must =
			everyone ||
			row.level <= 3 ||
			prompt.eggs.includes(entity.id) ||
			prompt.picks.includes(entity.id);
		if (must) {
			if (!ok) {
				found.push({
					at: entity.id,
					message: Object.hasOwn(file.checked, entity.id)
						? `${entity.id} changed after its fact check`
						: `${entity.id} has no fact check`,
				});
			}
		} else {
			others++;
			if (ok) othersMarked++;
		}
	}
	const need = Math.ceil(0.2 * others);
	if (othersMarked < need) {
		found.push({
			at: '',
			message: `only ${othersMarked} of the other ${others} members are fact checked, 20% (${need}) are needed`,
		});
	}
	return found;
}

export function reasonProblems(prompt: Prompt, index: NameIndex): Found[] {
	const found: Found[] = [];
	const plain = prompt.flags.includes('plain-names');
	prompt.invalid.forEach((wrong, i) => {
		if (!wrong.duringPlay) return;
		const named = shownName(wrong.reason, index, plain);
		if (named !== null) {
			found.push({
				at: `invalid[${i}].reason`,
				message: `${wrong.id}: the reason names ${named.label} ("${named.words}"), an answer above level 1; a reason shown during play must not`,
			});
		}
	});
	return found;
}

export function helpProblems(prompt: Prompt, index: NameIndex): Found[] {
	if (prompt.round !== 'standard' || prompt.help === null) return [];
	const named = shownName(
		prompt.help,
		index,
		prompt.flags.includes('plain-names'),
	);
	return named === null
		? []
		: [
				{
					at: 'help',
					message: `the help line names ${named.label} ("${named.words}"), an answer above level 1`,
				},
			];
}
