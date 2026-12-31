import { CompileError } from '../../src/core/match/compile.ts';
import { createMatcher } from '../../src/core/match/judge.ts';
import { membersOf, type Packed, packPrompt } from './pack.ts';
import { currentLevels } from './rules/levels.ts';
import type { Prompt, Tree } from './types.ts';

export type Matcher = ReturnType<typeof createMatcher>;

export function promptMatcher(
	tree: Tree,
	prompt: Prompt,
):
	| { matcher: Matcher; packed: Packed; current: boolean }
	| { problems: string[] } {
	const current = currentLevels(tree, prompt).rows !== null;
	try {
		const packed = packPrompt(
			tree,
			prompt,
			current
				? undefined
				: new Map(membersOf(tree, prompt).map((m) => [m.id, 1])),
		);
		return { matcher: createMatcher(packed.match), packed, current };
	} catch (error) {
		if (!(error instanceof CompileError)) throw error;
		return { problems: error.problems };
	}
}
