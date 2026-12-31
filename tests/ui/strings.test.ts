import assert from 'node:assert/strict';
import { test } from 'node:test';
import { strings } from '../../src/theme.ts';

test('light row label', () => {
	assert.equal(strings.lights(5), '5 of 8 bits');
	assert.equal(strings.lights(0), '0 of 8 bits');
	assert.equal(strings.answerLabel, 'Your answer');
	assert.deepEqual(strings.promptGlyph, { standard: '>', hard: '#' });
});

test('play panel wording', () => {
	assert.equal(strings.play.position(3, 6), '3 of 6');
	assert.equal(strings.play.where(3, 6), '3/6');
	assert.equal(strings.play.count(25), '25 accepted answers');
	assert.equal(strings.play.next, 'Next');
	assert.equal(strings.play.finish, 'See your round');
	assert.equal(strings.play.skip, 'Skip');
});

test('the wording the screens need', () => {
	assert.equal(strings.launch, '2026-12-19');
	assert.deepEqual(strings.first, {
		title: 'Sound',
		withSound: 'Play with sound',
		muted: 'Play muted',
	});
	assert.equal(strings.summary.rank(0), 'No colour yet');
	assert.equal(strings.summary.rank(24), '24-bit colour');
	assert.equal(strings.home.done(31, 48, 24), '31 / 48 · 24-bit colour');
	assert.equal(strings.play.explained('No.', ''), 'No.');
	assert.equal(strings.play.explained('No.', '3'), 'No. 3 s back.');
	assert.equal(strings.play.explained('It runs', '3'), 'It runs. 3 s back.');
	assert.equal(strings.play.explained('It runs', ''), 'It runs');
});

test('no button or label is longer than 28 characters', () => {
	const texts = (group: object): string[] =>
		Object.values(group).filter((v): v is string => typeof v === 'string');
	const { egg, pick, ...labels } = strings.play;
	for (const text of [
		...texts(labels),
		...texts(strings.home),
		...texts(strings.first),
		...texts(strings.settings),
		strings.summary.share,
		strings.summary.home,
	])
		assert.ok(text.length <= 28, text);
});

test('the suggestions read as one sentence with a count of bits', () => {
	assert.equal(strings.summary.could, 'You could have said:');
	assert.equal(strings.summary.worth('C#', 3), 'C# (3 bits)');
	assert.equal(strings.summary.worth('Go', 1), 'Go (1 bit)');
});

test('the About page credits its maker and ends its sources with the type credit', () => {
	assert.equal(strings.about.made.text, 'Made by Sameer Hussain.');
	assert.equal(
		strings.about.sources.credit,
		'Type: Departure Mono by Helena Zhang, SIL Open Font License.',
	);
});
