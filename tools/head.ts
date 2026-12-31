import type { Plugin } from 'vite';
import { themeColour } from '../src/generated/head.ts';
import { strings } from '../src/theme.ts';
import { pageTitle } from '../src/ui/text.ts';

const DESCRIPTION =
	'A daily trivia game about computing where rarer answers score more.';

export function originOf(
	env: Record<string, string | undefined>,
): string | null {
	const asked = env.RAREBIT_ORIGIN;
	if (asked === undefined || asked === '') return null;
	let url: URL;
	try {
		url = new URL(asked);
	} catch {
		url = new URL('invalid:');
	}
	if (
		(url.protocol !== 'http:' && url.protocol !== 'https:') ||
		url.origin !== asked
	)
		throw new Error(
			`RAREBIT_ORIGIN must be an http or https origin with no path, such as https://example.org, not ${asked}`,
		);
	return url.origin;
}

const PAGES: Record<string, string | null> = {
	'/index.html': null,
	'/404.html': null,
	'/standard/index.html': strings.roundName.standard,
	'/hard/index.html': strings.roundName.hard,
	'/about/index.html': strings.about.title,
};

export function titleFor(name: string, path: string): string | null {
	if (!(path in PAGES)) return null;
	const page = PAGES[path];
	return page === null || page === undefined ? name : pageTitle(name, page);
}

const attr = (text: string) =>
	text.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

export function pageHead(
	html: string,
	p: {
		title: string;
		description: string;
		themeColor: string;
		origin: string | null;
	},
): string {
	const title = attr(p.title);
	const description = attr(p.description);
	const tags = [
		`<meta name="description" content="${description}">`,
		`<meta name="theme-color" content="${p.themeColor}">`,
		'<link rel="icon" href="/favicon.svg" type="image/svg+xml">',
		`<meta property="og:title" content="${title}">`,
		`<meta property="og:description" content="${description}">`,
		'<meta property="og:type" content="website">',
		`<meta property="og:image" content="${p.origin ?? ''}/share.png">`,
		'<meta name="twitter:card" content="summary_large_image">',
		...(p.origin === null
			? []
			: [`<meta property="og:url" content="${p.origin}/">`]),
	];
	return html
		.replace(/<title>[\s\S]*?<\/title>/, '')
		.replace('</head>', `<title>${title}</title>\n${tags.join('\n')}\n</head>`);
}

export function headPlugin(): Plugin {
	return {
		name: 'rarebit-head',
		transformIndexHtml: {
			order: 'pre',
			handler(html, ctx) {
				const title = titleFor(strings.name, ctx.path);
				if (title === null) return html;
				return pageHead(html, {
					title,
					description: DESCRIPTION,
					themeColor: themeColour,
					origin: originOf(process.env),
				});
			},
		},
	};
}
