import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	expandTune,
	lintTune,
	soundingAt,
	TICKS_PER_STEP,
	type Tune,
	transposeTune,
} from '../../src/audio/score.ts';
import { groove } from '../../src/theme.ts';

const g = expandTune(groove);
test('expands four bars of sixteen steps', () => {
	assert.equal(g.totalSteps, 64);
	assert.deepEqual(
		[0, 16, 32, 48].map((s) => g.chordAtStep[s]?.symbol),
		['Dmaj9', 'B7b9', 'Em9', 'A13'],
	);
});
test('bass and arp in bar 1', () => {
	const bar1 = (v: string) =>
		g.events
			.filter((e) => e.voice === v && e.tick < 16 * TICKS_PER_STEP)
			.map((e) => [
				e.tick / TICKS_PER_STEP,
				e.durTicks / TICKS_PER_STEP,
				e.midi,
			]);
	assert.deepEqual(bar1('bass'), [
		[0, 6, 50],
		[6, 2, 45],
		[8, 6, 45],
		[14, 2, 47],
	]); // last is B, the next root
	assert.deepEqual(bar1('arp'), [
		[2, 2, 57],
		[4, 2, 64],
		[10, 2, 61],
		[12, 2, 66],
	]);
});
test('the last bar anticipates the first chord again', () => {
	const last = g.events.filter((e) => e.voice === 'bass').at(-1);
	assert.ok(last);
	assert.deepEqual([last.tick / TICKS_PER_STEP, last.midi], [62, 50]);
});
test('lint accepts the groove and names what is wrong otherwise', () => {
	assert.deepEqual(lintTune(groove), []);
	assert.match(
		lintTune({
			...groove,
			patterns: { ...groove.patterns, bass: '1-----5-5-----N' },
		}).join('\n'),
		/bass.*16/,
	);
	assert.match(
		lintTune({
			...groove,
			lead: { A: 'r:4 F#5:2 E5:2 C#5:6 r:1 | r:16 | r:16 | r:16' },
		}).join('\n'),
		/lead.*A.*bar 1/,
	);
	assert.match(
		lintTune({ ...groove, chords: { A: 'Dsus4 | B7b9 | Em9 | A13' } }).join(
			'\n',
		),
		/Dsus4/,
	);
	assert.match(
		lintTune({
			...groove,
			lead: { A: 'r:4 G5:8 r:4 | r:16 | r:16 | r:16' },
		}).join('\n'),
		/lead.*bar 1.*G5/,
	);
	assert.match(
		lintTune({ ...groove, form: ['A', 'B'] }).join('\n'),
		/section B/,
	);
});
test('transposing moves chords and lead together', () => {
	const up = expandTune(transposeTune(groove, 3));
	assert.equal(up.chordAtStep[0]?.symbol, 'Fmaj9');
	assert.deepEqual(lintTune(transposeTune(groove, 3)), []);
});
test('soundingAt reports held notes', () => {
	assert.deepEqual(soundingAt(g, 3, ['bass', 'arp']).sort(), [50, 57]);
	assert.deepEqual(soundingAt(g, 0, ['arp']), []);
});

const lintWith = (over: Partial<Tune>): string =>
	lintTune({ ...groove, ...over }).join('\n');
const leadA = (bar1: string) => ({ A: `${bar1} | r:16 | r:16 | r:16` });
const pat = (over: Partial<Tune['patterns']>) => ({
	patterns: { ...groove.patterns, ...over },
});

test('lint: lead range and density', () => {
	assert.match(
		lintWith({ lead: leadA('r:4 G4:2 r:10') }),
		/lead A bar 1: G4 is outside/,
	);
	assert.match(
		lintWith({ lead: leadA('r:4 B5:2 r:10') }),
		/lead A bar 1: B5 is outside/,
	);
	assert.match(
		lintWith({ lead: leadA('r:2 D5:2 E5:2 F#5:2 A5:2 E5:2 D5:2 r:2') }),
		/lead A bar 1: 6 notes, at most 5/,
	);
});
test('lint: malformed lead tokens', () => {
	for (const token of ['G5', 'r:-2', 'r:1.5', 'r:abc', 'r:0']) {
		const msg = lintWith({ lead: leadA(`r:16 ${token}`) });
		assert.ok(
			msg.includes(`lead A bar 1: token "${token}" has no valid duration`),
			msg,
		);
	}
	assert.match(
		lintWith({ lead: leadA('r:12 H5:4') }),
		/lead A bar 1: unknown note H5/,
	);
});
test('lint: chord bars', () => {
	assert.match(
		lintWith({ chords: { A: 'Dmaj9 | B7b9 | Em9 | A13 |' } }),
		/chords A bar 5: empty bar/,
	);
	assert.match(
		lintWith({ chords: { A: 'Dmaj9 B7b9 Em9 | B7b9 | Em9 | A13' } }),
		/chords A bar 1: 3 chords, at most 2/,
	);
});
test('lint: pattern alphabets and holds', () => {
	assert.match(
		lintWith(pat({ bass: '1-----5-5-----Q-' })),
		/pattern bass: unknown character "Q" at step 15/,
	);
	assert.match(
		lintWith(pat({ arp: ['..a-c-....b-d-.e', groove.patterns.arp[1]] })),
		/pattern arp\[0\]: unknown character "e"/,
	);
	assert.match(
		lintWith(pat({ shaker: 'x.X.x.X.x.X.x.Xo' })),
		/pattern shaker: unknown character "o"/,
	);
	assert.match(
		lintWith(pat({ rim: ['x.....x.....x..X', groove.patterns.rim[1]] })),
		/pattern rim\[0\]: unknown character "X"/,
	);
	assert.match(
		lintWith(pat({ kick: 'x.....o.x.....oX' })),
		/pattern kick: unknown character "X"/,
	);
	assert.match(
		lintWith(pat({ bass: '-1----5-5-----N-' })),
		/pattern bass: "-" at step 1 has nothing to hold/,
	);
	assert.match(
		lintWith(pat({ arp: ['..a-c-....b.-d..', groove.patterns.arp[1]] })),
		/pattern arp\[0\]: "-" at step 13/,
	);
});
test('lint: lead and chord sections must agree', () => {
	assert.match(
		lintWith({ lead: { A: 'r:16 | r:16 | r:16' } }),
		/lead A: 3 bars, chords A has 4/,
	);
	assert.match(
		lintWith({ lead: { ...groove.lead, B: 'r:16' } }),
		/lead B: no chords section B/,
	);
});
test('expandTune refuses a score the linter rejects', () => {
	assert.throws(() => expandTune({ ...groove, form: ['A', 'B'] }), /section B/);
	assert.throws(() => expandTune({ ...groove, lead: leadA('r:16 G5') }), /G5/);
	assert.doesNotThrow(() => lintTune({ ...groove, lead: leadA('H5:4') }));
});
