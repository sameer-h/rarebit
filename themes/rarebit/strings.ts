import type { Round } from '../../src/core/types.ts';

const name = 'Rarebit';

export const strings = {
	name,
	lights: (n: number): string => `${n} of 8 bits`,
	answerLabel: 'Your answer',
	hardTag: 'HARD',
	roundName: { standard: 'Standard', hard: 'Hard' } as Record<Round, string>,
	relaxedMark: 'relaxed',
	promptGlyph: { standard: '>', hard: '#' } as Record<Round, string>,
	launch: '2026-12-19',
	play: {
		position: (i: number, n: number): string => `${i} of ${n}`,
		where: (i: number, n: number): string => `${i}/${n}`,
		count: (n: number): string => `${n} accepted answers`,
		next: 'Next',
		finish: 'See your round',
		skip: 'Skip',
		start: 'Start',
		relaxed: 'Relaxed (no timer)',
		ask: (label: string): string => `Did you mean ${label}? Press Enter again.`,
		rejected: (input: string): string => `Not on the list: ${input}`,
		hint: (first: string, letters: number): string =>
			`Hint: starts with ${first}, ${letters} letters`,
		explained: (reason: string, back: string): string =>
			back === ''
				? reason
				: `${reason}${/[.!?]$/.test(reason) ? '' : '.'} ${back} s back.`,
		result: (label: string, bits: number): string =>
			`${label}: ${bits} of 8 bits`,
		corrected: (typed: string, label: string, bits: number): string =>
			`${typed} → ${label}: ${bits} of 8 bits`,
		miss: 'No answer.',
		egg: 'An Easter egg.',
		pick: 'A popular pick: it feels rare, but many say it.',
		timeLeft: (seconds: number): string => `${seconds} seconds left`,
	},
	home: {
		fresh: 'Not played today',
		live: (answered: number, of: number): string =>
			`${answered} of ${of} answered`,
		done: (total: number, max: number, rank: number): string =>
			rank === 0
				? `${total} / ${max}`
				: `${total} / ${max} · ${rank}-bit colour`,
		closed: 'Closed early',
		streak: (days: number): string => `Streak ${days}`,
		play: 'Play',
		carryOn: 'Continue',
		see: 'See your round',
		review: 'Review pages',
		about: 'About',
	},
	about: {
		title: 'About',
		home: 'Home',
		what: {
			heading: 'What this is',
			text: 'A daily trivia game about computing. Each day brings two rounds of six questions, the same for everyone. Any accepted answer scores, and a rarer one scores more.',
		},
		scoring: {
			heading: 'Scoring',
			text: 'One bit for any accepted answer, and one more each time your answer puts you in a rarer half of the crowd. Every question hides one to three Easter eggs worth all eight bits.',
		},
		rarity: {
			heading: 'Where rarity comes from',
			text: "Rarity is estimated, not counted: from how often a subject's Wikipedia article is read, how many language editions cover it, how often its tag is used on Stack Overflow, and a language model's estimate of what people would say. Nothing you type leaves your browser.",
		},
		sources: {
			heading: 'Sources',
			text: 'Each list of answers is built from these sources. A second pass checks lines against the pages they link to: every answer people are likely to give, and at least a fifth of the rest. The lines themselves are written for this game.',
			credit: 'Type: Departure Mono by Helena Zhang, SIL Open Font License.',
		},
		made: {
			heading: 'Credits',
			text: 'Made by Sameer Hussain.',
		},
		data: {
			heading: 'Your data',
			text: 'No account, no cookies, no tracking. Your progress and streaks are saved only in this browser, on this device.',
		},
		independence: {
			heading: 'Independence',
			text: `${name} is an independent game. It is not affiliated with Krillion or with any other trivia game.`,
		},
	},
	notFound: { text: 'This page is not here.', home: 'Home' },
	first: { title: 'Sound', withSound: 'Play with sound', muted: 'Play muted' },
	summary: {
		total: (total: number, max: number): string => `${total} / ${max}`,
		rank: (rank: number): string =>
			rank === 0 ? 'No colour yet' : `${rank}-bit colour`,
		share: 'Share',
		shareText: 'Text to share',
		shared: 'Shared.',
		copied: 'Copied.',
		byHand:
			'This browser would not copy. The text is selected: copy it by hand.',
		all: (count: number): string => `All ${count} answers`,
		noList: 'The list of answers could not be loaded. Reload to try again.',
		bits: (bits: number): string => `${bits} of 8 bits`,
		yours: 'yours',
		could: 'You could have said:',
		worth: (label: string, bits: number): string =>
			`${label} (${bits} ${bits === 1 ? 'bit' : 'bits'})`,
		more: 'more',
		moreAbout: (label: string): string => `More about ${label}`,
		egg: 'Easter egg',
		pick: 'popular pick',
		estimated: 'Rarity is estimated until there are players.',
		home: 'Home',
	},
	settings: {
		open: 'Settings',
		sound: 'Sound',
		on: 'On',
		muted: 'Muted',
		music: 'Music',
		effects: 'Effects',
		scanlines: 'Scanlines',
		fast: 'Fast reveals',
		close: 'Close',
		quieter: (name: string): string => `${name} quieter`,
		louder: (name: string): string => `${name} louder`,
		minus: '-',
		plus: '+',
		level: (step: number): string => (step === 0 ? 'Off' : `${step} of 4`),
	},
	notice: {
		unavailable:
			"Today's round could not be loaded. Check the connection and reload.",
		changed:
			'The prompts changed, so this round was closed with the answers you had given.',
		played: 'This round was already played today.',
		notSaving: 'Progress is not being saved on this device.',
		wrong: (what: string): string => `Something went wrong: ${what}`,
	},
};
