import assert from 'node:assert/strict';
import { test } from 'node:test';
import { feedbackText } from '../../src/dev/audition/feedback.ts';

test('feedback block', () => {
	assert.equal(
		feedbackText({
			preset: 'soft',
			bpm: 104,
			muted: ['shaker'],
			notes: 'lead too bright',
		}),
		'Audition feedback\npreset: soft\ntempo: 104\nmuted: shaker\nnotes: lead too bright',
	);
	assert.match(
		feedbackText({ preset: 'chip', bpm: 108, muted: [], notes: '' }),
		/muted: none\nnotes: \(none\)$/,
	);
});

test('feedback lists every muted voice and trims the notes', () => {
	assert.equal(
		feedbackText({
			preset: 'glass',
			bpm: 92,
			muted: ['shaker', 'rim', 'kick'],
			notes: '  arp too quiet \n',
		}),
		'Audition feedback\npreset: glass\ntempo: 92\nmuted: shaker, rim, kick\nnotes: arp too quiet',
	);
	assert.match(
		feedbackText({ preset: 'chip', bpm: 108, muted: [], notes: '   ' }),
		/notes: \(none\)$/,
	);
});
