import { normalise } from '../../src/core/match/normalise.ts';
import { promptMatcher } from './matcher.ts';
import { labelOn, membersOf } from './pack.ts';
import type { Prompt, Tree } from './types.ts';

const LISTED = 3;

const wordsOf = (text: string): string[] => normalise(text).tokens;

export function trapNotes(tree: Tree, prompt: Prompt): string[] {
	const built = promptMatcher(tree, prompt);
	if ('problems' in built) return [];
	const members = membersOf(tree, prompt);
	const groups: {
		notes: string[];
		text: string;
		form: string;
		labels: string[];
	}[] = [];
	for (const wrong of prompt.invalid) {
		for (const form of wrong.forms) {
			const words = wordsOf(form);
			const isAffix = prompt.affixes.some(
				(a) => wordsOf(a).join(' ') === words.join(' '),
			);
			if (words.length === 0 || isAffix) continue;
			const texts = prompt.affixes
				.filter((a) => !wordsOf(a).every((w) => words.includes(w)))
				.flatMap((a) => [`${form} ${a}`, `${a} ${form}`]);
			const verdicts = texts.map((t) => ({ text: t, v: built.matcher(t) }));
			const wrongText = verdicts.find((x) => x.v.kind === 'invalid')?.text;
			if (wrongText === undefined) continue;
			const group = {
				notes: [] as string[],
				text: wrongText,
				form,
				labels: [] as string[],
			};
			for (const member of members) {
				const reached = verdicts.some(
					(x) =>
						(x.v.kind === 'accept' || x.v.kind === 'confirm') &&
						x.v.answer.id === member.id,
				);
				if (reached) continue;
				const shown = labelOn(prompt, member);
				const name = [shown, member.label, ...member.aliases].find((n) => {
					const held = new Set(wordsOf(n));
					return words.every((w) => held.has(w));
				});
				if (name === undefined) continue;
				const lead = `"${form}" is a wrong answer, and with an affix word (as in "${wrongText}") it never reaches`;
				group.labels.push(shown);
				group.notes.push(
					name === shown
						? `${lead} the answer called "${name}"`
						: `${lead} ${shown}, also called "${name}"`,
				);
			}
			if (group.notes.length > 0) groups.push(group);
		}
	}
	return groups
		.map((g, at) => ({ g, at }))
		.sort((a, b) => b.g.labels.length - a.g.labels.length || a.at - b.at)
		.flatMap(({ g }) => {
			const n = g.labels.length;
			if (n === 1) return g.notes;
			const more = n > LISTED ? ` and ${n - LISTED} more` : '';
			return [
				`"${g.text}" is told the reason for "${g.form}", but ${n} answers carry that word: ${g.labels.slice(0, LISTED).join(', ')}${more}`,
			];
		});
}
