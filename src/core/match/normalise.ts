export interface Normalised {
	tokens: string[];
	key: string;
	joins: number[];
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
const KEY_NAMES: Record<string, string> = {
	',': 'comma',
	'.': 'period',
	'/': 'slash',
	'\\': 'backslash',
	'`': 'backtick',
	'~': 'tilde',
	"'": 'quote',
	'\u2019': 'quote',
	';': 'semicolon',
	':': 'colon',
	'[': 'left bracket',
	']': 'right bracket',
	'-': 'minus',
	'=': 'equals',
	_: 'underscore',
	'?': 'question mark',
	'!': 'exclamation mark',
	'<': 'less than',
	'>': 'greater than',
	'|': 'pipe',
};
const LAST_KEY =
	/(?<![\p{L}\p{N}])(ctrl|control|cmd|command|alt|opt|option|shift|win|windows|super|meta|fn|globe)(\s*[+-]\s*|\s+)([,./\\`~'\u2019;:[\]\-=_?!<>|])\s*$/iu;
const JOIN = '\uE000';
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

function nameLastKey(text: string): string {
	return text.replace(
		LAST_KEY,
		(_, held: string, between: string, symbol: string) =>
			`${held}${between.includes('+') ? '+' : ' '}${KEY_NAMES[symbol] ?? ''}`,
	);
}

export function unifyApostrophes(text: string): string {
	return text.replace(/[\u2018\u2019\u02BC\u2032`\u00B4]/g, "'");
}

export function normalise(input: string): Normalised {
	let text = unifyApostrophes(nameLastKey(input))
		.normalize('NFKC')
		.toLowerCase();
	text = text.normalize('NFD').replace(/\p{M}/gu, '').normalize('NFC');
	text = text.replace(/[øłđðþßæœı]/g, (c) => FOLDS[c] ?? c);
	text = text.replace(/[\p{Cf}\uE000]/gu, '');
	text = text.replace(/[\u2010-\u2015\u2212]/g, '-');
	text = foldDots(text);
	text = text.replace(/(?<=[\p{L}\p{N}])-+(?![\p{L}\p{N}-])/gu, (run) =>
		' minus'.repeat(run.length).concat(' '),
	);
	text = text.replace(/-/g, ' ');
	text = text.replace(
		/(?<=[\p{L}\p{N}])\+(?=[\p{L}\p{N}])|(?<=[\p{L}\p{N}]\s+)\+(?=\s*[\p{L}\p{N}])/gu,
		` ${JOIN} `,
	);
	text = text.replace(/[+#&*]/g, (c) => WORDS[c] ?? ' ');
	text = text.replace(/'/g, '');
	text = text.replace(/[^\p{L}\p{N}.\s\uE000]/gu, ' ');
	const words = text.split(/\s+/).filter((t) => t !== '');
	const joins = words.flatMap((word, i) => (word === JOIN ? [i] : []));
	const tokens = words.map((word) => (word === JOIN ? 'plus' : word));
	return { tokens, key: tokens.join(''), joins };
}
