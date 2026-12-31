export interface Passage {
	heading: string;
	text: string;
}

export const wordsOf = (text: string): string[] =>
	text
		.toLowerCase()
		.replace(/[^\p{L}\p{N}]+/gu, ' ')
		.split(' ')
		.filter((w) => w !== '');

const HEADING = /^=+\s*(.*?)\s*=+$/;

export function passagesOf(text: string): Passage[] {
	const found: Passage[] = [];
	let heading = '';
	for (const raw of text.split('\n')) {
		const line = raw.trim();
		if (line === '') continue;
		if (/^==.*==$/.test(line)) {
			heading = (HEADING.exec(line)?.[1] ?? '').trim();
		} else {
			found.push({ heading, text: raw });
		}
	}
	return found;
}

function holds(words: string[], term: string[]): boolean {
	for (let i = 0; i + term.length <= words.length; i++) {
		if (term.every((w, k) => words[i + k] === w)) return true;
	}
	return false;
}

export function holdsAll(text: string, terms: string[]): boolean {
	const folded = terms.map(wordsOf);
	if (folded.length === 0 || folded.some((t) => t.length === 0)) return false;
	const words = wordsOf(text);
	return folded.every((t) => holds(words, t));
}

export function passagesWith(text: string, terms: string[]): Passage[] {
	const folded = terms.map(wordsOf);
	if (folded.length === 0 || folded.some((t) => t.length === 0)) return [];
	return passagesOf(text).filter((p) => {
		const words = wordsOf(p.text);
		return folded.every((t) => holds(words, t));
	});
}
