export const HYPHEN_JOIN_LIMIT = 20;

const JOINER = '\u2060';

// The font has no non-breaking hyphen (U+2011), so a word joiner (U+2060)
// after a hyphen inside a word stops the line breaking there.
export function noBreakHyphens(text: string): string {
	return text.replace(/\S+/g, (word) =>
		Array.from(word.replaceAll(JOINER, '')).length > HYPHEN_JOIN_LIMIT
			? word
			: word.replace(/(?<=\S)-(?=[^\s\u2060])/g, '-\u2060'),
	);
}

export function longestUnbreakableRun(text: string): string {
	let longest = '';
	for (const piece of noBreakHyphens(text).split(/\s+|(?<=-)(?!\u2060)/)) {
		const run = piece.replaceAll(JOINER, '');
		if (Array.from(run).length > Array.from(longest).length) longest = run;
	}
	return longest;
}

export function pageTitle(name: string, page: string): string {
	return `${name} · ${page}`;
}
