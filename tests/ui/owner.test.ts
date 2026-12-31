import assert from 'node:assert/strict';
import test from 'node:test';
import { openSave, roundKeys } from '../../src/core/save.ts';
import { claim, fenced, holds, ownerKey } from '../../src/ui/game/owner.ts';
import { record } from '../core/history-helpers.ts';
import { begin, play } from '../core/round-helpers.ts';
import { memoryStore } from '../core/save-helpers.ts';

test('a round has two keys, its active round and its history', () => {
	assert.deepEqual(roundKeys('hard'), ['rb.active.hard', 'rb.history.hard']);
});

test('claim writes the id and says so, or says false when the store throws', () => {
	const store = memoryStore();
	assert.equal(ownerKey('standard'), 'rb.tab.standard');
	assert.equal(claim(store, 'standard', 'a'), true);
	assert.equal(store.data.get('rb.tab.standard'), 'a');
	store.fail(true);
	assert.equal(claim(store, 'standard', 'b'), false);
});

test('holds is false only when a different id is stored', () => {
	const store = memoryStore();
	assert.equal(holds(store, 'hard', 'a'), true);
	claim(store, 'hard', 'a');
	assert.equal(holds(store, 'hard', 'a'), true);
	assert.equal(holds(store, 'hard', 'b'), false);
	const broken = {
		...store,
		getItem: (): string | null => {
			throw new Error('denied');
		},
	};
	assert.equal(holds(broken, 'hard', 'b'), true);
	const odd = {
		...store,
		getItem: () => undefined as unknown as string | null,
	};
	assert.equal(holds(odd, 'hard', 'b'), true);
});

test('fenced passes reads and other keys, and stops writes to its keys once not holding', () => {
	const store = memoryStore({ 'rb.active.hard': 'x' });
	let holding = true;
	let lost = 0;
	const f = fenced(
		store,
		['rb.active.hard'],
		() => holding,
		() => lost++,
	);
	assert.equal(f.getItem('rb.active.hard'), 'x');
	f.setItem('rb.active.hard', 'y');
	assert.equal(store.data.get('rb.active.hard'), 'y');
	holding = false;
	f.setItem('rb.settings', 's');
	assert.equal(store.data.get('rb.settings'), 's');
	assert.equal(f.getItem('rb.active.hard'), 'y');
	assert.throws(() => f.setItem('rb.active.hard', 'z'), Error);
	assert.throws(() => f.removeItem('rb.active.hard'), Error);
	assert.equal(store.data.get('rb.active.hard'), 'y');
	assert.equal(lost, 2);
});

test('with two tabs over one store the newer claim wins and the older save stops writing', () => {
	const store = memoryStore();
	let lost = 0;
	const mine = (id: string, on: () => void) => {
		claim(store, 'standard', id);
		return openSave(
			fenced(
				store,
				roundKeys('standard'),
				() => holds(store, 'standard', id),
				on,
			),
		);
	};
	const a = mine('a', () => lost++);
	const state = play([begin()]).state;
	a.setActive('standard', state);
	const first = store.data.get('rb.active.standard');
	assert.ok(first !== undefined);
	let lostB = 0;
	const b = mine('b', () => lostB++);
	a.setActive('standard', null);
	assert.equal(store.data.get('rb.active.standard'), first);
	assert.equal(lost, 1);
	assert.equal(a.mode, 'memory');
	b.addDay('standard', record(5, [1]));
	assert.equal(lostB, 0);
	assert.equal(b.mode, 'ok');
	assert.ok(store.data.get('rb.history.standard')?.includes('"day":5'));
});
