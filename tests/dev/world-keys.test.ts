import assert from 'node:assert/strict';
import test from 'node:test';
import { keyAction } from '../../src/dev/world/keys.ts';

test('keys 1 to 8 answer, S skips, H hides or shows the panel, and nothing else is taken', () => {
	const key = (
		k: string,
		more: Partial<
			Record<'altKey' | 'ctrlKey' | 'metaKey' | 'repeat', boolean>
		> = {},
	) =>
		keyAction({
			key: k,
			altKey: false,
			ctrlKey: false,
			metaKey: false,
			repeat: false,
			...more,
		});
	for (let bits = 1; bits <= 8; bits++)
		assert.deepEqual(key(String(bits)), { type: 'answer', bits });
	assert.deepEqual([key('s'), key('S')], [{ type: 'skip' }, { type: 'skip' }]);
	assert.deepEqual(
		[key('h'), key('H')],
		[{ type: 'panel' }, { type: 'panel' }],
	);
	for (const k of [' ', '0', '9', 'Enter', 'Tab', 'a', '12', ''])
		assert.equal(key(k), null, JSON.stringify(k));
	for (const more of [
		{ altKey: true },
		{ ctrlKey: true },
		{ metaKey: true },
		{ repeat: true },
	])
		for (const k of ['3', 's', 'h']) assert.equal(key(k, more), null);
});
