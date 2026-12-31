const ANY_TAG = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)\b([^>]*?)(\/?)>/g;
const VOID = new Set([
	'br',
	'img',
	'hr',
	'input',
	'meta',
	'link',
	'wbr',
	'col',
]);
const OMITTED = [
	'navbox',
	'reflist',
	'references',
	'mw-references-wrap',
	'toc',
	'hatnote',
	'catlinks',
	'sidebar',
	'metadata',
	'infobox',
	'ambox',
	'mw-editsection',
];
const ENTITY = /&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|nbsp);/gi;
const NAMED: Record<string, string> = {
	amp: '&',
	lt: '<',
	gt: '>',
	quot: '"',
	nbsp: ' ',
};

function decode(text: string): string {
	return text.replace(ENTITY, (whole, body: string) => {
		const key = body.toLowerCase();
		const n = key.startsWith('#x')
			? Number.parseInt(key.slice(2), 16)
			: key.startsWith('#')
				? Number.parseInt(key.slice(1), 10)
				: null;
		if (n === null)
			return Object.hasOwn(NAMED, key) ? (NAMED[key] ?? whole) : whole;
		return Number.isInteger(n) && n >= 0 && n <= 0x10ffff
			? String.fromCodePoint(n)
			: whole;
	});
}

function withoutOmitted(html: string): string {
	let out = '';
	let copied = 0;
	let skipping: { name: string; depth: number; from: number } | null = null;
	for (const match of html.matchAll(ANY_TAG)) {
		const [whole, slash, rawName = '', attributes = '', selfClosing] = match;
		const name = rawName.toLowerCase();
		const at = match.index ?? 0;
		if (VOID.has(name) || selfClosing === '/') continue;
		if (skipping === null) {
			if (slash === '' && omitted(attributes)) {
				skipping = { name, depth: 1, from: at };
			}
			continue;
		}
		if (name !== skipping.name) continue;
		skipping.depth += slash === '' ? 1 : -1;
		if (skipping.depth === 0) {
			out += html.slice(copied, skipping.from);
			copied = at + whole.length;
			skipping = null;
		}
	}
	return out + html.slice(copied);
}

function omitted(attributes: string): boolean {
	const found = /\bclass\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(attributes);
	return (found?.[1] ?? found?.[2] ?? '')
		.split(/\s+/)
		.some((c) => OMITTED.includes(c));
}

const plain = (html: string): string =>
	decode(
		html
			.replace(
				/<sup\b[^>]*\bclass="[^"]*\breference\b[^"]*"[^>]*>[\s\S]*?<\/sup>/gi,
				'',
			)
			.replace(/<[^>]*>/g, ''),
	)
		.replace(/\[\s*edit\s*\]/gi, '')
		.replace(/[^\S\n]+/g, ' ')
		.trim();

export function textFromPage(page: string): string {
	const html = withoutOmitted(
		page
			.replace(/<!--[\s\S]*?-->/g, '')
			.replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '')
			.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ''),
	);
	const blocks: string[][] = [];
	const marked = html
		.replace(/<pre\b[^>]*>([\s\S]*?)<\/pre>/gi, (_, inner: string) => {
			const lines = decode(inner.replace(/<[^>]*>/g, ''))
				.split('\n')
				.map((l) => l.replace(/\s+$/, ''));
			while (lines[0] === '') lines.shift();
			while (lines.at(-1) === '') lines.pop();
			blocks.push(lines);
			return `\n\uE000${blocks.length - 1}\uE000\n`;
		})
		.replace(
			/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi,
			(_, _level: string, inner: string) => `\n== ${plain(inner)} ==\n`,
		)
		.replace(/<\/t[dh]>/gi, ' | ')
		.replace(
			/<br\b[^>]*>|<\/?(?:p|li|dt|dd|tr|div|ul|ol|dl|table|caption|blockquote)\b[^>]*>/gi,
			'\n',
		);
	const lines: string[] = [];
	for (const raw of marked.split('\n')) {
		const marker = /^\uE000(\d+)\uE000$/.exec(raw.trim());
		if (marker !== null) {
			lines.push(...(blocks[Number(marker[1])] ?? []));
			continue;
		}
		const line = plain(raw)
			.replace(/(?:\s*\|)+$/, '')
			.trim();
		if (line !== '' && !/^\|+$/.test(line)) lines.push(line);
	}
	return lines.join('\n');
}
