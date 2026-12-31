import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { strings } from '../../src/theme.ts';
import { timerSegments } from '../../src/ui/kit/timer.ts';

test('the lit segments come first, so the bar empties from the right', () => {
	const { left, segments } = timerSegments(4, 30);
	assert.equal(left, 4);
	assert.deepEqual(
		segments.map((s) => s.on),
		[...Array(4).fill(true), ...Array(26).fill(false)],
	);
});

test('the last five seconds are the five leftmost segments', () => {
	const { segments } = timerSegments(30, 30);
	assert.deepEqual(
		segments.map((s) => s.last),
		[...Array(5).fill(true), ...Array(25).fill(false)],
	);
});

test('a part second still shows its segment, and the count stays inside the bar', () => {
	assert.equal(timerSegments(4.2, 30).left, 5);
	assert.equal(timerSegments(0, 30).left, 0);
	assert.equal(timerSegments(-3, 30).left, 0);
	assert.equal(timerSegments(99, 30).left, 30);
	assert.equal(timerSegments(99, 30).segments.length, 30);
});

test('the bar lays its segments out left to right, in the order the rule gives them', () => {
	const css = readFileSync('src/ui/kit.css', 'utf8');
	const rule = /\.px-timer\s*\{([^}]*)\}/.exec(css);
	assert.ok(rule, '.px-timer rule exists');
	assert.doesNotMatch(rule[1] ?? '', /row-reverse|flex-end|direction\s*:/);
	assert.match(
		readFileSync('src/ui/kit/TimerBar.tsx', 'utf8'),
		/timerSegments\(seconds, total\)/,
	);
});

test('the time a screen reader hears comes from the strings file', () => {
	assert.equal(strings.play.timeLeft(12), '12 seconds left');
	const bar = readFileSync('src/ui/kit/TimerBar.tsx', 'utf8');
	assert.ok(bar.includes('strings.play.timeLeft(left)'));
	assert.ok(!bar.includes('seconds left'));
});
