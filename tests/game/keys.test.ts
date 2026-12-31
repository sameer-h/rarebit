import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	keepsFocus,
	resultKey,
	revealButton,
	revealKey,
	revealTap,
} from '../../src/game/keys.ts';

test('any key ends a run; Enter or the space bar moves on; keys held with a modifier are left alone', () => {
	const key = (k: string, more = {}) => ({
		key: k,
		altKey: false,
		ctrlKey: false,
		metaKey: false,
		...more,
	});
	for (const k of ['a', 'Enter', ' ', 'Escape', 'ArrowDown', '7'])
		assert.equal(revealKey(true, key(k)), 'finish', k);
	for (const k of ['Tab', 'Shift', 'Control', 'Alt', 'Meta', 'CapsLock'])
		assert.equal(revealKey(true, key(k)), null, k);
	assert.deepEqual(
		[revealKey(false, key('Enter')), revealKey(false, key(' '))],
		['next', 'next'],
	);
	for (const k of ['a', 'Escape', 'Tab', '7'])
		assert.equal(revealKey(false, key(k)), null, k);
	for (const more of [{ altKey: true }, { ctrlKey: true }, { metaKey: true }])
		for (const running of [true, false])
			assert.equal(revealKey(running, key('Enter', more)), null);
});

test("function keys stay the browser's: F5 during a run reloads the page", () => {
	const key = (k: string) => ({
		key: k,
		altKey: false,
		ctrlKey: false,
		metaKey: false,
	});
	assert.equal(revealKey(true, key('F5')), null);
	assert.equal(revealKey(true, key('F12')), null);
	assert.equal(revealKey(true, key('F')), 'finish');
	assert.equal(revealKey(true, key('Escape')), 'finish');
});

test('the Next button is Enter', () => {
	assert.equal(revealButton(true), 'finish');
	assert.equal(revealButton(false), 'next');
});

test('a press leaves focus where it is during play, except on a field or in a dialog', () => {
	for (const spot of ['control', 'panel', 'scene'] as const) {
		assert.equal(keepsFocus(true, spot), true, spot);
		assert.equal(keepsFocus(false, spot), false, spot);
	}
	assert.equal(keepsFocus(true, 'field'), false);
	assert.equal(keepsFocus(true, 'dialog'), false);
});

test('only a press on the scene itself ends a run, and it never moves on', () => {
	assert.equal(revealTap(true, 'scene'), 'finish');
	assert.equal(revealTap(false, 'scene'), null);
	for (const spot of ['field', 'dialog', 'control', 'panel'] as const)
		assert.equal(revealTap(true, spot), null, spot);
});

test("while a result is on show a key ends a run or moves on, but a key on a control or in a dialog is that control's", () => {
	const key = (k: string, repeat = false) => ({
		key: k,
		altKey: false,
		ctrlKey: false,
		metaKey: false,
		repeat,
	});
	assert.deepEqual(resultKey(true, key('x'), 'field'), {
		act: 'finish',
		swallow: true,
	});
	assert.deepEqual(resultKey(false, key('Enter'), 'field'), {
		act: 'next',
		swallow: true,
	});
	assert.deepEqual(resultKey(false, key('x'), 'field'), {
		act: null,
		swallow: false,
	});
	assert.deepEqual(resultKey(true, key('Enter', true), 'field'), {
		act: null,
		swallow: true,
	});
	for (const k of ['Enter', ' ']) {
		assert.deepEqual(
			resultKey(true, key(k), 'control'),
			{ act: null, swallow: false },
			k,
		);
		assert.deepEqual(
			resultKey(false, key(k), 'control'),
			{ act: null, swallow: false },
			k,
		);
		assert.deepEqual(
			resultKey(false, key(k, true), 'control'),
			{ act: null, swallow: true },
			k,
		);
	}
	assert.deepEqual(resultKey(true, key('x'), 'control'), {
		act: 'finish',
		swallow: true,
	});
	assert.deepEqual(resultKey(true, key('Enter'), 'dialog'), {
		act: null,
		swallow: false,
	});
	assert.deepEqual(resultKey(false, key(' '), 'dialog'), {
		act: null,
		swallow: false,
	});
	assert.deepEqual(resultKey(true, key('Tab'), 'scene'), {
		act: null,
		swallow: false,
	});
});
