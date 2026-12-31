import { labelOn, membersOf, ratingOf } from '../pack.ts';
import { sameComposite, TARGETS, WEIGHTS } from '../rarity.ts';
import {
	emptyTopOnTie,
	panelStatus,
	shortestName,
	TYPEABLE,
} from '../rules/levels.ts';
import { loadTree } from '../shape.ts';
import type { Prompt, RarityRow, SignalName, Tree } from '../types.ts';
import { fail, findPrompt, isOut, type Out, writeWhole } from './shared.ts';

function rated(
	dir: string,
	id: string,
): { tree: Tree; prompt: Prompt; rows: RarityRow[] } | Out {
	const { tree } = loadTree(dir);
	const prompt = findPrompt(tree, id);
	if (isOut(prompt)) return prompt;
	const rating = ratingOf(tree, prompt);
	if (rating.problems.length > 0) return fail(...rating.problems);
	const status = panelStatus(tree, prompt);
	if (status?.revision != null) {
		return fail(
			`the panel is for revision ${status.revision}, the prompt is at revision ${prompt.revision}: run the panel again`,
		);
	}
	if (status !== null && status.problems.length > 0) {
		return fail(...status.problems);
	}
	return { tree, prompt, rows: rating.rows };
}

const emptyTopLine = (tie: { size: number; level: 5 | 6 }): string =>
	tie.level === 6
		? `no answer on level 7: the ${tie.size} rarest answers are tied on level 6`
		: `no answer on levels 6 and 7: the ${tie.size} rarest answers are tied on level 5`;

const panelAloneLine = (prompt: Prompt): string[] =>
	prompt.panelOnly.length === 0
		? []
		: [
				`ranked on the panel alone (${prompt.panelOnly.length}): ${prompt.panelOnly.map((x) => x.id).join(', ')}`,
			];

const placed = (row: RarityRow): number =>
	row.level === 8 ? row.auto : row.level;

export function levelsList(dir: string, id: string): Out {
	const found = rated(dir, id);
	if ('lines' in found) return found;
	const { tree, prompt, rows } = found;
	const labels = new Map(
		membersOf(tree, prompt).map((m) => [m.id, labelOn(prompt, m)]),
	);
	const labelOf = (rowId: string): string => labels.get(rowId) ?? rowId;
	const lines = TARGETS.map((_, i) => {
		const here = rows.filter((r) => placed(r) === i + 1);
		const names = here.map((r) => {
			if (prompt.picks.includes(r.id)) return `${labelOf(r.id)} (pick)`;
			if (r.level !== 8 && r.level !== r.auto) {
				return `${labelOf(r.id)} (moved from ${r.auto})`;
			}
			return labelOf(r.id);
		});
		return `level ${i + 1} (${here.length}):${names.length === 0 ? '' : ` ${names.join(', ')}`}`;
	});
	lines.push(...panelAloneLine(prompt));
	const tied = emptyTopOnTie(rows);
	if (tied !== null) lines.push(emptyTopLine(tied));
	const eggs = prompt.eggs.flatMap((egg) => {
		const row = rows.find((r) => r.id === egg);
		return row === undefined
			? []
			: [`${labelOf(egg)} (from level ${row.auto})`];
	});
	lines.push(eggs.length === 0 ? 'eggs: none' : `eggs: ${eggs.join(', ')}`);
	return { lines, ok: true };
}

export function levels(dir: string, id: string): Out {
	const found = rated(dir, id);
	if ('lines' in found) return found;
	const { tree, prompt, rows } = found;
	writeWhole(dir, `rarity/${id}.json`, {
		prompt: id,
		revision: prompt.revision,
		answers: rows,
	});
	const lines = TARGETS.map((target, i) => {
		const here = rows.filter((r) => placed(r) === i + 1);
		const share = here.reduce((sum, r) => sum + r.share, 0);
		return `level ${i + 1}: ${here.length} answers, ${Math.round(share * 100)}% of players (target ${Math.round(target * 100)}%)`;
	});
	for (let r = 0; r < rows.length; ) {
		let end = r + 1;
		while (
			end < rows.length &&
			sameComposite(
				rows[end]?.composite ?? Number.NaN,
				rows[r]?.composite ?? Number.NaN,
			)
		) {
			end++;
		}
		if (end - r >= 2) {
			lines.push(
				`tied on level ${rows[r]?.auto}: ${rows
					.slice(r, end)
					.map((x) => x.id)
					.join(', ')}`,
			);
		}
		r = end;
	}
	lines.push(...panelAloneLine(prompt));
	const topTied = emptyTopOnTie(rows);
	if (topTied !== null) lines.push(emptyTopLine(topTied));
	const flagged = rows.filter((r) => r.flags.includes('pick?'));
	if (flagged.length > 0) {
		lines.push(`pick? ${flagged.map((r) => r.id).join(', ')}`);
	}
	const panel = tree.panels.find((f) => f.prompt === id);
	const runs = panel?.runs ?? [];
	const named = new Map<string, number>();
	for (const run of runs) {
		const picks: unknown = run.picks;
		if (!Array.isArray(picks)) continue;
		for (const pick of new Set(picks)) {
			if (typeof pick === 'string') named.set(pick, (named.get(pick) ?? 0) + 1);
		}
	}
	const members = new Map(membersOf(tree, prompt).map((m) => [m.id, m]));
	const popular = rows
		.flatMap((r) => {
			const count = members.has(r.id) ? (named.get(r.id) ?? 0) : 0;
			return count > 0 ? [{ id: r.id, count }] : [];
		})
		.sort((a, b) => b.count - a.count);
	if (popular.length > 0) {
		lines.push(
			`named as a popular pick by the panel: ${popular.map((p) => `${p.id} (${p.count} of ${runs.length} runs)`).join(', ')}`,
		);
	}
	const own = tree.signals.find((s) => s.set === prompt.set);
	const meanOf = (rowId: string): string => {
		const total = runs.reduce(
			(sum, run) =>
				sum +
				(Object.hasOwn(run.familiarity, rowId)
					? (run.familiarity[rowId] ?? 0)
					: 0),
			0,
		);
		return (runs.length === 0 ? 0 : total / runs.length).toFixed(1);
	};
	const candidates = [...rows].reverse().flatMap((row) => {
		const member = members.get(row.id);
		const label = member === undefined ? '' : labelOn(prompt, member);
		if (
			row.auto < 5 ||
			row.auto > 7 ||
			member === undefined ||
			shortestName(member) > TYPEABLE
		) {
			return [];
		}
		const langs =
			own !== undefined && Object.hasOwn(own.entities, row.id)
				? own.entities[row.id]?.langs
				: null;
		return [
			`${label} (level ${row.auto}, ${langs ?? '?'} editions, panel ${meanOf(row.id)})`,
		];
	});
	lines.push(
		`egg candidates, rarest first: ${candidates.length === 0 ? 'none' : candidates.join(', ')}`,
	);
	return { lines, ok: true };
}

export function levelsTry(dir: string, id: string, signal: SignalName): Out {
	const found = rated(dir, id);
	if ('lines' in found) return found;
	const { tree, prompt, rows } = found;
	if (prompt.signals.includes(signal)) {
		return { lines: [`${id} already lists ${signal}`], ok: true };
	}
	if (WEIGHTS[prompt.round][signal] === 0) {
		return fail(`${signal} has no weight in the ${prompt.round} round`);
	}
	const trial = ratingOf(tree, {
		...prompt,
		signals: [...prompt.signals, signal],
	});
	if (trial.problems.length > 0) return fail(...trial.problems);
	const labels = new Map(
		membersOf(tree, prompt).map((m) => [m.id, labelOn(prompt, m)]),
	);
	const labelOf = (rowId: string): string => labels.get(rowId) ?? rowId;
	const now = new Map(trial.rows.map((r) => [r.id, r]));
	const byHand = new Map(prompt.overrides.map((o) => [o.id, o.level]));
	const moved: string[] = [];
	const held: string[] = [];
	for (const row of rows) {
		const next = now.get(row.id);
		if (next === undefined) continue;
		const level = byHand.get(row.id);
		if (level !== undefined) {
			held.push(
				`${labelOf(row.id)}: moved by hand to ${level}; the formula gave ${row.auto}, with ${signal} it gives ${next.auto}`,
			);
		} else if (next.auto !== row.auto) {
			moved.push(`${labelOf(row.id)}: ${row.auto} \u2192 ${next.auto}`);
		}
	}
	return {
		lines: [
			`with ${signal}: ${moved.length} answers change level`,
			...moved,
			...held,
		],
		ok: true,
	};
}
