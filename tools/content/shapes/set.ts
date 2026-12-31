import { normalise } from '../../../src/core/match/normalise.ts';
import type { AnswerSet, Entity, Source } from '../types.ts';
import {
	anyStr,
	bad,
	type Ctx,
	date,
	https,
	idOf,
	isRec,
	item,
	keys,
	labelOf,
	list,
	matching,
	named,
	noRepeats,
	oneOf,
	size,
	str,
	sub,
	table,
	whole,
} from './kit.ts';

export function source(c: Ctx, v: unknown, at: string): Source {
	const o = keys(c, v, at, [
		'id',
		'name',
		'url',
		'licence',
		'attribution',
		'version',
		'retrieved',
	]);
	return {
		id: idOf(c, o.id, sub(at, 'id')),
		name: str(c, o.name, sub(at, 'name')),
		url: o.url === null ? null : https(c, o.url, sub(at, 'url')),
		licence: str(c, o.licence, sub(at, 'licence')),
		attribution: anyStr(c, o.attribution, sub(at, 'attribution')),
		version: str(c, o.version, sub(at, 'version')),
		retrieved: str(c, o.retrieved, sub(at, 'retrieved')),
	};
}

function explainOf(c: Ctx, v: unknown, at: string): Entity['explain'] {
	const o = keys(c, v, at, [], ['standard', 'hard']);
	const explain: Entity['explain'] = {};
	if (o.standard !== undefined)
		explain.standard = str(c, o.standard, sub(at, 'standard'));
	if (o.hard !== undefined) explain.hard = str(c, o.hard, sub(at, 'hard'));
	if (isRec(v) && o.standard === undefined && o.hard === undefined) {
		bad(c, at, 'needs a line for standard or hard');
	}
	return explain;
}

function factsOf(c: Ctx, v: unknown, at: string): Entity['facts'] {
	const o = keys(c, v, at, [], ['year', 'country', 'namedAfter']);
	const facts: Entity['facts'] = {};
	if (o.year !== undefined)
		facts.year = whole(-3000, 2100)(c, o.year, sub(at, 'year'));
	if (o.country !== undefined) {
		facts.country = matching(/^[A-Z]{2}$/, 'must be two capital letters')(
			c,
			o.country,
			sub(at, 'country'),
		);
	}
	if (o.namedAfter !== undefined)
		facts.namedAfter = str(c, o.namedAfter, sub(at, 'namedAfter'));
	return facts;
}

function lookupOf(c: Ctx, v: unknown, at: string): Entity['lookup'] {
	const o = keys(c, v, at, [], ['wiki', 'so', 'esolang']);
	const lookup: Entity['lookup'] = {};
	if (o.wiki !== undefined) lookup.wiki = str(c, o.wiki, sub(at, 'wiki'));
	if (o.so !== undefined) lookup.so = str(c, o.so, sub(at, 'so'));
	if (o.esolang !== undefined) {
		lookup.esolang = str(c, o.esolang, sub(at, 'esolang'));
	}
	return lookup;
}

function aliasesOf(c: Ctx, v: unknown, at: string, label: string): string[] {
	const aliases = list(c, v, at, labelOf);
	const labelKey = normalise(label).key;
	const found: string[] = [];
	aliases.forEach((alias, i) => {
		const key = normalise(alias).key;
		if (key === '') return;
		if (key === labelKey) bad(c, item(at, i), 'is the same as the label');
		else if (found.includes(key)) bad(c, item(at, i), 'repeats another alias');
		found.push(key);
	});
	return aliases;
}

function entity(c: Ctx, v: unknown, at: string): Entity {
	const o = keys(c, v, at, [
		'id',
		'label',
		'wikidata',
		'aliases',
		'explain',
		'link',
		'facts',
		'lookup',
		'sources',
	]);
	const label = labelOf(c, o.label, sub(at, 'label'));
	const id = idOf(c, o.id, sub(at, 'id'));
	if (id === 'other' || id === 'blank')
		bad(c, sub(at, 'id'), `${id} is a name the panel uses for its own counts`);
	return {
		id,
		label,
		wikidata:
			o.wikidata === null
				? null
				: matching(
						/^Q[1-9][0-9]*$/,
						'must be null or a Wikidata id like Q486598',
					)(c, o.wikidata, sub(at, 'wikidata')),
		aliases: aliasesOf(c, o.aliases, sub(at, 'aliases'), label),
		explain: explainOf(c, o.explain, sub(at, 'explain')),
		link: o.link === null ? null : https(c, o.link, sub(at, 'link')),
		facts: factsOf(c, o.facts, sub(at, 'facts')),
		lookup: lookupOf(c, o.lookup, sub(at, 'lookup')),
		sources: list(c, o.sources, sub(at, 'sources'), idOf, 1),
	};
}

export function answerSet(c: Ctx, v: unknown, name: string): AnswerSet {
	const o = keys(
		c,
		v,
		'',
		[
			'id',
			'title',
			'rule',
			'scope',
			'sources',
			'asOf',
			'reviewBy',
			'entities',
			'also',
		],
		['apart'],
	);
	const entities = list(c, o.entities, 'entities', entity);
	noRepeats(
		c,
		entities.map((e) => e.id),
		(i) => `entities[${i}].id`,
	);
	const own = entities.map((e) => e.id);
	const also = list(c, o.also, 'also', idOf);
	also.forEach((id, i) => {
		if (own.includes(id))
			bad(c, item('also', i), 'names an own entity of this set');
	});
	return {
		id: named(c, o.id, 'id', name),
		title: str(c, o.title, 'title'),
		rule: oneOf(['registry', 'list', 'curated'])(c, o.rule, 'rule'),
		scope: str(c, o.scope, 'scope'),
		sources: list(c, o.sources, 'sources', idOf, 1),
		asOf: date(c, o.asOf, 'asOf'),
		reviewBy: date(c, o.reviewBy, 'reviewBy'),
		entities,
		also,
		apart: table(c, o.apart, 'apart', (c2, x, at) => {
			const key = at.slice('apart.'.length);
			if (!own.includes(key))
				bad(c2, at, `${key} is not an own entity of this set`);
			if (typeof x !== 'string' || size(x) < 20 || size(x) > 200) {
				bad(c2, at, 'must be 20 to 200 characters');
				return '';
			}
			return x;
		}),
	};
}
