export interface Profile {
	name: string;
	dpr: number;
	width: number;
	height: number;
}

export const PROFILES: Profile[] = [
	{ name: 'desktop-1x', dpr: 1, width: 1280, height: 720 },
	{ name: 'laptop-125', dpr: 1.25, width: 1536, height: 864 },
	{ name: 'phone-2x', dpr: 2, width: 390, height: 844 },
	{ name: 'android-2625', dpr: 2.625, width: 412, height: 915 },
	{ name: 'phone-3x', dpr: 3, width: 393, height: 852 },
	{ name: 'phone-320', dpr: 2, width: 320, height: 568 },
];

export interface Page {
	name: string;
	path: string;
	anchors: string[];
}

export const PAGES: Page[] = [
	{
		name: 'gallery',
		path: '/gallery.html',
		anchors: [
			'palette',
			'type',
			'kit',
			'mock',
			'sprites',
			'controls',
			...([0, 1, 2, 3] as const).flatMap((stage) =>
				(['standard', 'hard'] as const).map(
					(round) => `mock-${stage}-${round}`,
				),
			),
		],
	},
	{
		name: 'audition',
		path: '/audition.html',
		anchors: [
			'audition',
			'aud-groove',
			'aud-tempo',
			'aud-reward',
			'aud-feedback',
		],
	},
	{ name: 'home', path: '/?pictures=1', anchors: ['game'] },
	{ name: 'standard', path: '/standard/?pictures=1', anchors: ['game'] },
	{ name: 'hard', path: '/hard/?pictures=1', anchors: ['game'] },
	{ name: 'review', path: '/review.html', anchors: ['review'] },
	{ name: 'world', path: '/world.html?pictures=1', anchors: ['world'] },
	...(['typing', 'notes', 'reveal'] as const).map((state) => ({
		name: `layout-${state}`,
		path: `/layout.html?state=${state}&keyboard=336&pictures=1`,
		anchors: ['layout'],
	})),
];

export interface Shot {
	url: string;
	name: string;
	width: number;
	height: number;
	dpr: number;
}

function framed(path: string): string {
	return path.replace(
		/[?&=]/g,
		(c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
	);
}

export function shotList(baseUrl: string): Shot[] {
	const pages = PROFILES.flatMap((p) =>
		PAGES.flatMap((page) =>
			page.anchors.map((anchor) => ({
				url: `${baseUrl}/_shot.html?p=${framed(page.path)}&w=${p.width}&h=${p.height}&a=${anchor}`,
				name: `${p.name}-${page.name}-${anchor}.png`,
				width: p.width,
				height: p.height,
				dpr: p.dpr,
			})),
		),
	);
	return [
		...pages,
		{
			url: `${baseUrl}/world.html?check=1`,
			name: 'desktop-1x-world-check.png',
			width: 1280,
			height: 720,
			dpr: 1,
		},
	];
}

export function toTsv(shots: Shot[]): string {
	return shots
		.map((s) => `${s.width}\t${s.height}\t${s.dpr}\t${s.url}\t${s.name}\n`)
		.join('');
}
