import type { Http } from '../http.ts';
import { wordsOf } from '../passages.ts';
import { loadTree } from '../shape.ts';
import type { Entity } from '../types.ts';
import { articleText, type Wiki } from '../wikipedia.ts';
import { fail, type Out, setMembers, spaced } from './shared.ts';

export function sharedRun(a: string, b: string, words: number): string | null {
	const left = wordsOf(a);
	const right = wordsOf(b);
	for (let i = 0; i < left.length; i++) {
		let best = 0;
		for (let j = 0; j < right.length; j++) {
			let k = 0;
			while (
				i + k < left.length &&
				j + k < right.length &&
				left[i + k] === right[j + k]
			) {
				k++;
			}
			best = Math.max(best, k);
		}
		if (best >= words) return left.slice(i, i + best).join(' ');
	}
	return null;
}

function pageOf(link: string | null, prefix: string): string | null {
	if (link === null || !link.startsWith(prefix)) return null;
	const last = link.slice(prefix.length).split(/[#?]/)[0] ?? '';
	try {
		return spaced(decodeURIComponent(last));
	} catch {
		return spaced(last);
	}
}

function targetsOf(e: Entity): { wiki: Wiki; title: string }[] {
	const english =
		e.lookup.wiki ?? pageOf(e.link, 'https://en.wikipedia.org/wiki/');
	const esolang =
		e.lookup.esolang ?? pageOf(e.link, 'https://esolangs.org/wiki/');
	return [
		...(english === null ? [] : [{ wiki: 'en' as const, title: english }]),
		...(esolang === null ? [] : [{ wiki: 'esolang' as const, title: esolang }]),
	];
}

function isSection(e: Entity): boolean {
	return e.link !== null && /#./.test(e.link);
}

export async function review(
	dir: string,
	set: string,
	http: Http,
): Promise<Out> {
	const { tree } = loadTree(dir);
	const members = setMembers(tree, set);
	if (members === null) return fail(`no such set: ${set}`);
	const lines: string[] = [];
	const skipped: string[] = [];
	let ok = true;
	for (const e of members) {
		const targets = targetsOf(e);
		if (targets.length === 0) {
			skipped.push(e.id);
			continue;
		}
		lines.push(`${e.id}: ${e.label}`);
		const own: (readonly [string, string | undefined])[] = [
			['standard', e.explain.standard],
			['hard', e.explain.hard],
			...tree.prompts
				.filter((p) => p.set === set)
				.map((p) => [`${p.id} line`, p.shown[e.id]?.line] as const),
		];
		for (const [kind, line] of own) {
			if (line !== undefined) lines.push(`  ${kind}: ${line}`);
		}
		const english = targets.some((t) => t.wiki === 'en');
		for (const { title, wiki } of targets) {
			const found = await articleText(http, title, wiki);
			if (found === null) {
				lines.push(
					wiki === 'en'
						? `  LINK MISSING: no article titled "${title}"; correct the link or the lookup`
						: `  LINK MISSING: no page titled "${title}" on the Esolang wiki; correct the link or the lookup`,
				);
				ok = false;
				continue;
			}
			lines.push(`  extract: ${Array.from(found.text).slice(0, 300).join('')}`);
			if (wiki === 'esolang') {
				if (!english) {
					lines.push(
						e.wikidata === null
							? `  esolang page "${title}": no Wikidata item to compare`
							: `  esolang page "${title}": its item is not compared`,
					);
				}
			} else if (isSection(e)) {
				lines.push(`  section of "${found.title}": its item is not compared`);
			} else if (e.wikidata !== null && found.item !== e.wikidata) {
				lines.push(
					`  ITEM DIFFERS: ${found.item ?? 'none'} is not ${e.wikidata}; one of the two is wrong`,
				);
				ok = false;
			}
			for (const [kind, line] of own) {
				const copied =
					line === undefined ? null : sharedRun(line, found.text, 6);
				if (copied !== null) {
					lines.push(`  COPIED (${kind}): ${copied}`);
					ok = false;
				}
			}
		}
	}
	if (skipped.length > 0) {
		lines.push(`not compared, no article: ${skipped.join(', ')}`);
	}
	return { lines, ok };
}
