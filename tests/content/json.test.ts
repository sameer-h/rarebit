import assert from 'node:assert/strict';
import { test } from 'node:test';
import { field, isObject, parse } from '../../tools/content/json.ts';

test('only plain objects are objects', () => {
	assert.equal(isObject({}), true);
	for (const value of [null, [], 'x', 3, undefined])
		assert.equal(isObject(value), false);
});

test('a field is read only from the object itself', () => {
	assert.equal(field({ a: 1 }, 'a'), 1);
	assert.equal(field({}, 'constructor'), undefined);
	assert.equal(field({}, 'toString'), undefined);
	assert.equal(field({ constructor: 4 }, 'constructor'), 4);
	assert.equal(field([1], 'length'), undefined);
	assert.equal(field(null, 'a'), undefined);
});

test('text that is not JSON parses to null', () => {
	assert.deepEqual(parse('{"a":[1]}'), { a: [1] });
	assert.equal(parse('nope'), null);
	assert.equal(parse(''), null);
});
