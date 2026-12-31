export const gamePages = [
	{ path: '/standard/', round: 'standard' },
	{ path: '/hard/', round: 'hard' },
] as const;

export const reviewPages = [
	{
		path: '/gallery.html',
		title: 'Gallery',
		about: 'Colours, type, UI pieces, play screens, the rabbit and the egg.',
	},
	{
		path: '/audition.html',
		title: 'Audition',
		about: 'The music: three presets, tempo, mutes and reward runs.',
	},
	{
		path: '/world.html',
		title: 'World',
		about: 'The fields, the night and the rabbit, with buttons to score bits.',
	},
	{
		path: '/layout.html',
		title: 'Play layout',
		about: 'The play screen on sample content, for judging on a phone.',
	},
] as const;
