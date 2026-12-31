export interface Normalised {
	tokens: string[];
	key: string;
}

const FOLDS: Record<string, string> = {
	ø: 'o',
	ł: 'l',
	đ: 'd',
	ð: 'd',
	þ: 'th',
	ß: 'ss',
	æ: 'ae',
	œ: 'oe',
	ı: 'i',
};
const WORDS: Record<string, string> = {
	'+': ' plus ',
	'#': ' sharp ',
	'&': ' and ',
	'*': ' star ',
};
const ALNUM = /[\p{L}\p{N}]/u;
const DIGIT = /\p{N}/u;

function foldDots(text: string): string {
	const chars = Array.from(text);
	let out = '';
	chars.forEach((c, i) => {
		if (c !== '.') {
			out += c;
			return;
		}
		const before = chars[i - 1] ?? '';
		const after = chars[i + 1] ?? '';
		if (DIGIT.test(before) && DIGIT.test(after)) out += '.';
		else if (!ALNUM.test(before) && ALNUM.test(after)) out += ' dot ';
		else out += ' ';
	});
	return out;
}

export function unifyApostrophes(text: string): string {
	return text.replace(/[\u2018\u2019\u02BC\u2032`\u00B4]/g, "'");
}

export function normalise(input: string): Normalised {
	let text = unifyApostrophes(input).normalize('NFKC').toLowerCase();
	text = text.normalize('NFD').replace(/\p{M}/gu, '').normalize('NFC');
	text = text.replace(/[øłđðþßæœı]/g, (c) => FOLDS[c] ?? c);
	text = text.replace(/\p{Cf}/gu, '');
	text = text.replace(/[\u2010-\u2015\u2212]/g, '-');
	text = foldDots(text);
	text = text.replace(/(?<=[\p{L}\p{N}])-+(?![\p{L}\p{N}-])/gu, (run) =>
		' minus'.repeat(run.length).concat(' '),
	);
	text = text.replace(/-/g, ' ');
	text = text.replace(/[+#&*]/g, (c) => WORDS[c] ?? ' ');
	text = text.replace(/'/g, '');
	text = text.replace(/[^\p{L}\p{N}.\s]/gu, ' ');
	const tokens = text.split(/\s+/).filter((t) => t !== '');
	return { tokens, key: tokens.join('') };
}
