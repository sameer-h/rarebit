import type { Problem } from '../tree.ts';
import type { AnswerSet, Entity, Tree } from '../types.ts';

export type Found = Omit<Problem, 'file'>;

const DAY = 86_400_000;
const ESOLANG_PAGES = 'https://esolangs.org/wiki/';

function earlierTwins(
	sorted: AnswerSet[],
	at: number,
	index: number,
	entity: Entity,
): { set: AnswerSet; entity: Entity }[] {
	if (entity.wikidata === null) return [];
	const found: { set: AnswerSet; entity: Entity }[] = [];
	for (const [n, other] of sorted.entries()) {
		if (n > at) break;
		const candidates =
			n === at ? other.entities.slice(0, index) : other.entities;
		for (const e of candidates) {
			if (e.wikidata === entity.wikidata) found.push({ set: other, entity: e });
		}
	}
	return found;
}

export function setProblems(tree: Tree, set: AnswerSet): Found[] {
	const found: Found[] = [];
	const sources = new Set(tree.sources.map((s) => s.id));
	const sorted = [...tree.sets].sort((a, b) => (a.id < b.id ? -1 : 1));
	const at = sorted.findIndex((s) => s.id === set.id);
	const unknown = (id: string, where: string) => {
		if (!sources.has(id)) {
			found.push({ at: where, message: `${id} is not in sources.json` });
		}
	};
	set.sources.forEach((id, i) => {
		unknown(id, `sources[${i}]`);
	});
	set.entities.forEach((entity, i) => {
		const holder = sorted
			.slice(0, at)
			.find((s) => s.entities.some((e) => e.id === entity.id));
		if (holder !== undefined) {
			found.push({
				at: `entities[${i}].id`,
				message: `${entity.id} is in two sets: ${holder.id} and ${set.id}`,
			});
		}
		const twin = earlierTwins(sorted, at, i, entity).find(
			(t) => !Object.hasOwn(t.set.apart, t.entity.id),
		);
		if (twin !== undefined && !Object.hasOwn(set.apart, entity.id)) {
			found.push({
				at: `entities[${i}].wikidata`,
				message: `${entity.id} and ${twin.set.id}:${twin.entity.id} are both ${entity.wikidata}: one real thing has one id`,
			});
		}
		const onEsolang =
			entity.lookup.esolang !== undefined ||
			(entity.link?.startsWith(ESOLANG_PAGES) ?? false);
		if (onEsolang && !entity.sources.includes('esolang')) {
			found.push({
				at: `entities[${i}].sources`,
				message: `${entity.id} links to the Esolang wiki and does not list esolang among its sources`,
			});
		}
		entity.sources.forEach((id, j) => {
			unknown(id, `entities[${i}].sources[${j}]`);
		});
	});
	for (const id of Object.keys(set.apart)) {
		const own = tree.sets.flatMap((s) => s.entities).find((e) => e.id === id);
		const item = own?.wikidata ?? null;
		const twinned =
			item !== null &&
			tree.sets.some((s) =>
				s.entities.some((e) => e.id !== id && e.wikidata === item),
			);
		if (!twinned) {
			found.push({
				at: `apart.${id}`,
				message: `${id} shares its Wikidata item with no other entity: "apart" has nothing to set it apart from`,
			});
		}
	}
	set.also.forEach((id, i) => {
		const elsewhere = tree.sets.some(
			(s) => s.id !== set.id && s.entities.some((e) => e.id === id),
		);
		if (!elsewhere) {
			found.push({
				at: `also[${i}]`,
				message: `${id} is not an entity of another set`,
			});
		}
	});
	const days =
		(Date.parse(`${set.reviewBy}T00:00:00Z`) -
			Date.parse(`${set.asOf}T00:00:00Z`)) /
		DAY;
	if (days <= 0) {
		found.push({ at: 'reviewBy', message: 'reviewBy must be after asOf' });
	} else if (days > 730) {
		found.push({
			at: 'reviewBy',
			message: 'reviewBy is more than 730 days after asOf',
		});
	}
	return found;
}
