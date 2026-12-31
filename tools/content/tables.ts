export interface Table {
	caption: string;
	rows: string[][];
}

const LEFT_OUT = ['navbox', 'ambox', 'metadata', 'sidebar', 'infobox'];
const TAG = /<(\/?)(table|tr|th|td|caption)\b([^>]*)>/gi;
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
		if (key.startsWith('#x'))
			return codePoint(Number.parseInt(key.slice(2), 16), whole);
		if (key.startsWith('#'))
			return codePoint(Number.parseInt(key.slice(1), 10), whole);
		return Object.hasOwn(NAMED, key) ? (NAMED[key] ?? whole) : whole;
	});
}

function codePoint(n: number, whole: string): string {
	return Number.isInteger(n) && n >= 0 && n <= 0x10ffff
		? String.fromCodePoint(n)
		: whole;
}

export function textOf(html: string): string {
	const plain = html
		.replace(
			/<sup\b[^>]*\bclass="[^"]*\breference\b[^"]*"[^>]*>[\s\S]*?<\/sup>/gi,
			'',
		)
		.replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '')
		.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
		.replace(/<br\b[^>]*>|<\/(?:p|li|div)>/gi, ' ')
		.replace(/<[^>]*>/g, '');
	return decode(plain).replace(/\s+/g, ' ').trim();
}

function classesOf(attributes: string): string[] {
	const found = /\bclass\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(attributes);
	return (found?.[1] ?? found?.[2] ?? '').split(/\s+/);
}

function tablesWhere(
	html: string,
	wanted: (classes: string[]) => boolean,
): Table[] {
	const tables: Table[] = [];
	let depth = 0;
	let keep = false;
	let caption = '';
	let rows: string[][] = [];
	let row: string[] | null = null;
	let open: { kind: 'cell' | 'caption'; from: number } | null = null;
	const close = (to: number) => {
		if (open === null) return;
		const text = textOf(html.slice(open.from, to));
		if (open.kind === 'caption') caption = text;
		else row?.push(text);
		open = null;
	};
	const endRow = () => {
		if (row?.some((cell) => cell !== '')) rows.push(row);
		row = null;
	};
	for (const match of html.matchAll(TAG)) {
		const [whole, slash, name = '', attributes = ''] = match;
		const tag = name.toLowerCase();
		const at = match.index ?? 0;
		const end = at + whole.length;
		if (tag === 'table') {
			if (slash === '') {
				if (depth === 0) {
					keep = wanted(classesOf(attributes));
					caption = '';
					rows = [];
					row = null;
					open = null;
				}
				depth += 1;
			} else if (depth > 0) {
				depth -= 1;
				if (depth === 0) {
					close(at);
					endRow();
					if (keep) tables.push({ caption, rows });
				}
			}
			continue;
		}
		if (depth !== 1) continue;
		if (tag === 'tr') {
			close(at);
			endRow();
			if (slash === '') row = [];
		} else if (tag === 'caption') {
			close(at);
			if (slash === '') open = { kind: 'caption', from: end };
		} else {
			close(at);
			if (slash === '') {
				row ??= [];
				open = { kind: 'cell', from: end };
			}
		}
	}
	return tables;
}

export function tablesOf(html: string): Table[] {
	return tablesWhere(
		html,
		(classes) => !classes.some((c) => LEFT_OUT.includes(c)),
	);
}

export function infoboxOf(html: string): string[] | null {
	const [box] = tablesWhere(html, (classes) => classes.includes('infobox'));
	if (box === undefined) return null;
	return box.rows.map((row) =>
		row.length === 1 ? (row[0] ?? '') : row.join(' | '),
	);
}

export interface ListBlock {
	heading: string;
	items: string[];
}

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
const LISTS = new Set(['ul', 'ol', 'dl']);
const ITEMS = new Set(['li', 'dt', 'dd']);
const NOT_LISTED = [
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
];

interface Open {
	name: string;
	closed: boolean;
	from: number;
	block: { block: ListBlock; slots: string[] } | null;
	item: { segs: string[]; from: number; slot: number } | null;
	parentItem: Open | null;
}

const headingText = (html: string): string =>
	textOf(html)
		.replace(/\[\s*edit\s*\]/gi, '')
		.replace(/\s+/g, ' ')
		.trim();

export function listsOf(page: string): ListBlock[] {
	const html = page
		.replace(/<!--[\s\S]*?-->/g, '')
		.replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '')
		.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '');
	const stack: Open[] = [];
	const blocks: { block: ListBlock; slots: string[] }[] = [];
	let heading = '';
	const finish = (entry: Open, at: number, after: number) => {
		if (entry.name === 'h2' || entry.name === 'h3' || entry.name === 'h4') {
			heading = headingText(html.slice(entry.from, at));
		}
		if (entry.item !== null && entry.block === null) {
			entry.item.segs.push(html.slice(entry.item.from, at));
			const owner = [...stack].reverse().find((e) => e.block !== null);
			const slots = owner?.block?.slots;
			if (slots !== undefined) {
				slots[entry.item.slot] = textOf(entry.item.segs.join(' '));
			}
		}
		if (LISTS.has(entry.name) && entry.parentItem?.item) {
			entry.parentItem.item.from = after;
		}
	};
	for (const match of html.matchAll(ANY_TAG)) {
		const [whole, slash, rawName = '', attributes = '', selfClosing] = match;
		const name = rawName.toLowerCase();
		const at = match.index ?? 0;
		const end = at + whole.length;
		if (VOID.has(name) || selfClosing === '/') continue;
		if (slash === '/') {
			let index = stack.length - 1;
			while (index >= 0 && stack[index]?.name !== name) index -= 1;
			if (index < 0) continue;
			while (stack.length > index) {
				const entry = stack.pop();
				if (entry !== undefined) finish(entry, at, end);
			}
			continue;
		}
		const classes = classesOf(attributes);
		const hidden =
			classes.some((c) => NOT_LISTED.includes(c)) ||
			stack.some((e) => e.name === 'table' || e.closed);
		const entry: Open = {
			name,
			closed: classes.some((c) => NOT_LISTED.includes(c)),
			from: end,
			block: null,
			item: null,
			parentItem: null,
		};
		const owner = [...stack].reverse().find((e) => e.block !== null) ?? null;
		const inList = stack.some((e) => LISTS.has(e.name));
		if (LISTS.has(name)) {
			const parentItem =
				[...stack].reverse().find((e) => e.item !== null) ?? null;
			if (parentItem?.item) {
				parentItem.item.segs.push(html.slice(parentItem.item.from, at));
				entry.parentItem = parentItem;
			}
			if (!inList && !hidden) {
				entry.block = { block: { heading, items: [] }, slots: [] };
				blocks.push(entry.block);
			}
		} else if (ITEMS.has(name) && owner?.block != null && !hidden) {
			entry.item = { segs: [], from: end, slot: owner.block.slots.length };
			owner.block.slots.push('');
		}
		stack.push(entry);
	}
	return blocks.flatMap(({ block, slots }) => {
		const items = slots.filter((t) => t !== '');
		return items.length === 0 ? [] : [{ heading: block.heading, items }];
	});
}
