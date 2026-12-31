export interface SimCounts {
	inputs: number;
	rejected: number | null;
	unreviewed: number | null;
	noise: number | null;
}

export function simLine(sim: SimCounts | null): string {
	if (sim === null) return 'Sim: no file';
	if (sim.rejected === null || sim.unreviewed === null || sim.noise === null)
		return `Sim: ${sim.inputs} inputs, not judged (the prompt does not compile)`;
	const tail =
		sim.unreviewed > 0 ? `${sim.unreviewed} NOT REVIEWED` : 'all reviewed';
	return `Sim: ${sim.inputs} inputs, ${sim.rejected} rejected (${sim.noise} noise), ${tail}`;
}

export function checkedLine(checked: { done: number; of: number }): string {
	return `Checked: ${checked.done} of ${checked.of}`;
}

export function countLine(count: number, noLink: number): string {
	return noLink > 0
		? `${count} answers, ${noLink} with no link`
		: `${count} answers`;
}

export function flagsLine(flags: string[]): string | null {
	return flags.length === 0 ? null : `Flags: ${flags.join(', ')}`;
}

const percent = (x: number) => `${Math.round(100 * x)}%`;

export function levelLine(l: {
	level: number;
	answers: number;
	share: number;
	target: number;
}): string {
	const answers = l.answers === 1 ? '1 answer' : `${l.answers} answers`;
	return `level ${l.level}: ${answers}, ${percent(l.share)} of players (target ${percent(l.target)})`;
}

export interface CardNotes {
	wording: string[];
	panelOnly: { label: string; reason: string }[];
	names: string[];
}

export function noteSections(
	card: CardNotes,
): { title: string; lines: string[] }[] {
	const sections = [
		{ title: 'Wording to look at', lines: card.wording },
		{
			title: 'Ranked on the panel alone',
			lines: card.panelOnly.map((x) => `${x.label}: ${x.reason}`),
		},
		{ title: 'Names to look at', lines: card.names },
	];
	return sections.filter((s) => s.lines.length > 0);
}

export const CARD_CUTS = { scope: 300, forms: 5, groups: 10, notes: 10 };

export function cutScope(scope: string): string {
	if (scope.length <= CARD_CUTS.scope) return scope;
	const head = scope.slice(0, CARD_CUTS.scope);
	const atWord = /\s/.test(scope.charAt(CARD_CUTS.scope)) || /\s$/.test(head);
	const cut = atWord ? head : head.replace(/\s+\S*$/, '');
	return `${cut.trimEnd()}… (${scope.length} characters; --all shows the whole)`;
}

export function cutForms(forms: string[]): string {
	const shown = forms.slice(0, CARD_CUTS.forms).join(', ');
	const more = forms.length - CARD_CUTS.forms;
	return more > 0 ? `${shown}, +${more} more` : shown;
}

export function cutGroups<T>(groups: T[]): {
	shown: T[];
	more: string | null;
} {
	const more = groups.length - CARD_CUTS.groups;
	if (more <= 0) return { shown: groups, more: null };
	return {
		shown: groups.slice(0, CARD_CUTS.groups),
		more: `and ${more} more ${more === 1 ? 'group' : 'groups'} of wrong answers`,
	};
}

export function cutNotes(lines: string[]): string[] {
	const more = lines.length - CARD_CUTS.notes;
	return more > 0
		? [...lines.slice(0, CARD_CUTS.notes), `and ${more} more`]
		: lines;
}

export function isCut(
	card: CardNotes & {
		scope: string;
		invalid: { forms: string[] }[];
	},
): boolean {
	return (
		card.scope.length > CARD_CUTS.scope ||
		card.invalid.length > CARD_CUTS.groups ||
		card.invalid.some((w) => w.forms.length > CARD_CUTS.forms) ||
		noteSections(card).some((s) => s.lines.length > CARD_CUTS.notes)
	);
}
