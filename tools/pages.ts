const gameFiles = [
	'index.html',
	'standard/index.html',
	'hard/index.html',
	'about/index.html',
	'404.html',
];

const reviewFiles = [
	'review.html',
	'gallery.html',
	'audition.html',
	'world.html',
	'layout.html',
];

export function isPublic(env: Record<string, string | undefined>): boolean {
	return env.RAREBIT_PUBLIC === '1';
}

export function pageFiles(env: Record<string, string | undefined>): string[] {
	return isPublic(env) ? gameFiles : [...gameFiles, ...reviewFiles];
}
