import type { TestPrompt } from '../src/content/fixture.ts';
import { labelOn, lineOn, membersOf } from './content/pack.ts';
import type { Tree } from './content/types.ts';

const LONGEST_SHORT = 7;

export function testLabels(prompts: Record<string, TestPrompt>): string[] {
	const labels = new Set<string>();
	for (const prompt of Object.values(prompts))
		for (const answer of prompt.match.answers)
			if (answer.label.length > LONGEST_SHORT) labels.add(answer.label);
	return [...labels];
}

export interface Egg {
	label: string;
	line: string | null;
}

export function eggsOf(tree: Tree): Egg[] {
	const eggs: Egg[] = [];
	for (const prompt of tree.prompts) {
		if (prompt.status !== 'ready') continue;
		for (const member of membersOf(tree, prompt))
			if (prompt.eggs.includes(member.id))
				eggs.push({
					label: labelOn(prompt, member),
					line: lineOn(prompt, member) ?? null,
				});
	}
	return eggs;
}

export function eggsToGuard(tree: Tree): { eggs: Egg[]; problems: string[] } {
	const eggs = eggsOf(tree);
	const problems: string[] = [];
	for (const prompt of tree.prompts) {
		if (prompt.status !== 'ready' || prompt.eggs.length === 0) continue;
		const members = new Set(membersOf(tree, prompt).map((m) => m.id));
		const lost = prompt.eggs.filter((id) => !members.has(id));
		if (lost.length > 0)
			problems.push(
				`${prompt.id}: the bundle guard found no answer for the Easter eggs ${lost.join(', ')}`,
			);
	}
	return { eggs, problems };
}

function written(line: string): string[] {
	const body = JSON.stringify(line).slice(1, -1);
	const ascii = body.replace(
		/[\u0080-\uffff]/g,
		(c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`,
	);
	return [line, body, ascii, ascii.replace(/'/g, "\\'")];
}

export function bundleLeaks(
	bundles: Record<string, string>,
	labels: string[],
	script: string,
	eggs: Egg[] = [],
): string[] {
	const found: string[] = [];
	for (const [file, text] of Object.entries(bundles))
		for (const { label, line } of eggs) {
			if (label.length > LONGEST_SHORT && text.includes(label))
				found.push(`${file} holds the Easter egg "${label}"`);
			if (line !== null && written(line).some((form) => text.includes(form)))
				found.push(`${file} holds the line about the Easter egg "${label}"`);
		}
	for (const [file, text] of Object.entries(bundles))
		for (const label of labels)
			if (text.includes(label) && !script.includes(label))
				found.push(`${file} holds the answer "${label}"`);
	return found;
}
