import type { Tune } from '../../../src/audio/score.ts';
export const groove: Tune = {
	bpm: 108,
	swing: 0.53,
	key: 'D',
	form: ['A'],
	chords: { A: 'Dmaj9 | B7b9 | Em9 | A13' },
	patterns: {
		bass: '1-----5-5-----N-',
		arp: ['..a-c-....b-d-..', '..b-d-....a-c-..'],
		shaker: 'x.X.x.X.x.X.x.X.',
		rim: ['x.....x.....x...', '....x.....x.....'],
		kick: 'x.....o.x.....o.',
	},
	lead: {
		A: 'r:4 F#5:2 E5:2 C#5:6 r:2 | r:4 A5:2 F#5:2 D#5:4 r:4 | r:6 G5:2 F#5:2 D5:6 | r:4 E5:2 F#5:4 r:6',
	},
};
