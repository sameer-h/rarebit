import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { DEFAULT_SETTINGS, openSave } from '../../src/core/save.ts';
import { record } from './history-helpers.ts';
import { begin, play } from './round-helpers.ts';
import { dump, memoryStore } from './save-helpers.ts';

const liveState = () =>
	play([begin(), { type: 'typed', ms: 5000, draft: 'py' }]).state;

test('a fresh store plays with defaults and writes nothing until asked', () => {
	const store = memoryStore();
	const save = openSave(store);
	assert.equal(save.mode, 'ok');
	assert.deepEqual(DEFAULT_SETTINGS, {
		sound: 'unset',
		music: 1,
		effects: 1,
		crt: true,
		fastReveals: false,
	});
	assert.deepEqual(save.settings(), DEFAULT_SETTINGS);
	assert.equal(save.active('standard'), null);
	assert.deepEqual(save.history('hard'), []);
	assert.equal(store.data.size, 0);
});
test('what is saved comes back, in this session and after a reopen', () => {
	const store = memoryStore();
	const save = openSave(store);
	save.setSettings({ sound: 'on', music: 0.5 });
	save.setActive('hard', liveState());
	save.addDay('standard', record(20_803, [1, 0]));
	assert.equal(store.data.get('rb.meta'), '{"v":1}');
	assert.deepEqual([...store.data.keys()].toSorted(), [
		'rb.active.hard',
		'rb.history.standard',
		'rb.meta',
		'rb.settings',
	]);
	for (const s of [save, openSave(store)]) {
		assert.deepEqual(s.settings(), {
			...DEFAULT_SETTINGS,
			sound: 'on',
			music: 0.5,
		});
		assert.deepEqual(s.active('hard'), liveState());
		assert.equal(s.active('standard'), null);
		assert.deepEqual(s.history('standard'), [record(20_803, [1, 0])]);
	}
	save.setActive('hard', null);
	assert.equal(store.data.has('rb.active.hard'), false);
	assert.equal(openSave(store).active('hard'), null);
});
test('history stays in day order, and a day keeps one record', () => {
	const save = openSave(memoryStore());
	save.addDay('hard', record(12, [1]));
	save.addDay('hard', record(10, [2]));
	save.addDay('hard', record(12, [5]));
	assert.deepEqual(save.history('hard'), [record(10, [2]), record(12, [5])]);
});
test('settings merge, volumes stay between 0 and 1, and a value of the wrong kind is ignored', () => {
	const save = openSave(memoryStore());
	save.setSettings({ music: 7, effects: -1, crt: false });
	assert.deepEqual(save.settings(), {
		...DEFAULT_SETTINGS,
		music: 1,
		effects: 0,
		crt: false,
	});
	save.setSettings({ music: Number.NaN, sound: 'loud' as never });
	assert.deepEqual(save.settings(), {
		...DEFAULT_SETTINGS,
		music: 1,
		effects: 0,
		crt: false,
	});
});
test('values that are not JSON, or not the right shape, are passed over without being destroyed', () => {
	const a = record(20_801, [1]);
	const b = record(20_802, [2]);
	const store = memoryStore({
		'rb.meta': '{"v":1}',
		'rb.settings': '{"sound":"loud","music":"x","crt":false}',
		'rb.active.standard': '{"v":1,"phase":',
		'rb.history.hard': 'not json',
		'rb.history.standard': JSON.stringify([a, { day: 'x' }, b]),
	});
	const before = dump(store);
	const save = openSave(store);
	assert.equal(save.mode, 'ok');
	assert.deepEqual(save.settings(), { ...DEFAULT_SETTINGS, crt: false });
	assert.equal(save.active('standard'), null);
	assert.deepEqual(save.history('hard'), []);
	assert.deepEqual(save.history('standard'), [a, b]);
	assert.deepEqual(dump(store), {
		...before,
		'rb.corrupt.history.hard': 'not json',
		'rb.corrupt.history.standard': before['rb.history.standard'],
	});
	save.addDay('hard', record(20_803, [3]));
	assert.deepEqual(JSON.parse(store.data.get('rb.history.hard') ?? ''), [
		record(20_803, [3]),
	]);
	assert.equal(store.data.get('rb.corrupt.history.hard'), 'not json');
});
test('saved data from a newer version is left alone', () => {
	const init = {
		'rb.meta': '{"v":2}',
		'rb.settings': '{"sound":"on","theme":"x"}',
		'rb.history.hard': '[{"future":true}]',
	};
	const store = memoryStore(init);
	const save = openSave(store);
	assert.equal(save.mode, 'readonly');
	save.setSettings({ crt: false });
	save.setActive('hard', liveState());
	save.addDay('hard', record(20_803, [1]));
	assert.deepEqual(dump(store), init);
	assert.deepEqual(save.settings(), {
		...DEFAULT_SETTINGS,
		sound: 'on',
		crt: false,
	});
	assert.deepEqual(save.history('hard'), [record(20_803, [1])]);
});
test('older data is migrated in order, once', () => {
	const store = memoryStore({
		'rb.meta': '{"v":1}',
		'rb.settings': '{"sound":"on"}',
		'rb.active.hard': 'old',
	});
	let runs = 0;
	const options = {
		schema: 3,
		migrations: [
			{
				from: 2,
				apply: (d: Record<string, string>) => {
					runs++;
					return Object.fromEntries(
						Object.entries(d).filter(([k]) => k !== 'rb.active.hard'),
					);
				},
			},
			{
				from: 1,
				apply: (d: Record<string, string>) => {
					runs++;
					return {
						...d,
						'rb.settings': JSON.stringify({
							...JSON.parse(d['rb.settings'] ?? '{}'),
							crt: false,
						}),
					};
				},
			},
		],
	};
	const save = openSave(store, options);
	assert.equal(save.mode, 'ok');
	assert.equal(store.data.get('rb.meta'), '{"v":3}');
	assert.equal(store.data.has('rb.active.hard'), false);
	assert.deepEqual(save.settings(), {
		...DEFAULT_SETTINGS,
		sound: 'on',
		crt: false,
	});
	openSave(store, options);
	assert.equal(runs, 2);
});
test('a missing migration step leaves the data alone', () => {
	const init = { 'rb.meta': '{"v":1}', 'rb.settings': '{"sound":"on"}' };
	const store = memoryStore(init);
	const save = openSave(store, {
		schema: 3,
		migrations: [{ from: 1, apply: (d) => ({ ...d, 'rb.settings': '{}' }) }],
	});
	assert.equal(save.mode, 'readonly');
	assert.deepEqual(dump(store), init);
});
test('data with no version mark, or an unreadable one, is read as the first version', () => {
	for (const meta of [undefined, 'x']) {
		const store = memoryStore({
			'rb.settings': '{"sound":"muted"}',
			...(meta ? { 'rb.meta': meta } : {}),
		});
		const save = openSave(store);
		assert.equal(save.mode, 'ok');
		assert.equal(save.settings().sound, 'muted');
		save.setSettings({ crt: false });
		assert.equal(store.data.get('rb.meta'), '{"v":1}');
	}
});
test('a store that throws on every call never throws at the caller', () => {
	const broken = {
		getItem(): string | null {
			throw new Error('denied');
		},
		setItem() {
			throw new Error('denied');
		},
		removeItem() {
			throw new Error('denied');
		},
	};
	const save = openSave(broken);
	assert.equal(save.mode, 'memory');
	save.setSettings({ sound: 'on' });
	save.setActive('hard', liveState());
	save.addDay('hard', record(20_803, [1]));
	assert.equal(save.settings().sound, 'on');
	assert.deepEqual(save.active('hard'), liveState());
	assert.equal(save.history('hard').length, 1);
});
test('a write that fails is kept in memory and written when the store recovers', () => {
	const store = memoryStore();
	const save = openSave(store);
	store.fail(true);
	save.addDay('hard', record(20_803, [1]));
	save.setSettings({ crt: false });
	assert.equal(save.mode, 'memory');
	assert.equal(store.data.size, 0);
	assert.equal(save.history('hard').length, 1);
	store.fail(false);
	save.setSettings({ fastReveals: true });
	assert.equal(save.mode, 'ok');
	assert.deepEqual([...store.data.keys()].toSorted(), [
		'rb.history.hard',
		'rb.meta',
		'rb.settings',
	]);
	assert.deepEqual(openSave(store).settings(), {
		...DEFAULT_SETTINGS,
		crt: false,
		fastReveals: true,
	});
});
test('the first-version fixture loads', () => {
	const fixture = JSON.parse(
		readFileSync('tests/fixtures/save/v1.json', 'utf8'),
	) as Record<string, string>;
	assert.deepEqual(Object.keys(fixture).toSorted(), [
		'rb.active.standard',
		'rb.history.hard',
		'rb.meta',
		'rb.settings',
	]);
	const save = openSave(memoryStore(fixture));
	assert.equal(save.mode, 'ok');
	assert.deepEqual(save.settings(), {
		sound: 'on',
		music: 0.5,
		effects: 1,
		crt: true,
		fastReveals: true,
	});
	assert.deepEqual(
		save.history('hard').map((r) => r.day),
		[20_801, 20_802],
	);
	assert.equal(save.active('standard')?.live?.draft, 'py');
});
test('after a failed read nothing is ever written, so unread data is safe', () => {
	const data = new Map([
		['rb.meta', '{"v":1}'],
		['rb.history.hard', JSON.stringify([record(20_801, [1])])],
	]);
	const before = Object.fromEntries(data);
	let writes = 0;
	const store = {
		getItem(): string | null {
			throw new Error('denied');
		},
		setItem(key: string, value: string) {
			writes++;
			data.set(key, value);
		},
		removeItem(key: string) {
			writes++;
			data.delete(key);
		},
	};
	const save = openSave(store);
	assert.equal(save.mode, 'memory');
	save.setSettings({ sound: 'on' });
	save.setActive('hard', liveState());
	save.addDay('hard', record(20_803, [3]));
	save.setActive('hard', null);
	assert.equal(save.mode, 'memory');
	assert.equal(writes, 0);
	assert.deepEqual(Object.fromEntries(data), before);
	assert.deepEqual(save.history('hard'), [record(20_803, [3])]);
});
test('a read that fails on a backup key stops every write', () => {
	const init = {
		'rb.meta': '{"v":1}',
		'rb.history.hard': 'new junk',
		'rb.corrupt.history.hard': 'older backup',
	};
	const data = new Map(Object.entries(init));
	let writes = 0;
	const store = {
		getItem(key: string): string | null {
			if (key === 'rb.corrupt.history.hard') throw new Error('denied');
			return data.get(key) ?? null;
		},
		setItem(key: string, value: string) {
			writes++;
			data.set(key, value);
		},
		removeItem(key: string) {
			writes++;
			data.delete(key);
		},
	};
	const save = openSave(store);
	save.addDay('hard', record(20_803, [1]));
	save.setSettings({ crt: false });
	assert.equal(save.mode, 'memory');
	assert.equal(writes, 0);
	assert.deepEqual(Object.fromEntries(data), init);
});
test('history that could not be backed up is not overwritten', () => {
	const junk = 'x'.repeat(700);
	const store = memoryStore({ 'rb.meta': '{"v":1}', 'rb.history.hard': junk });
	let refuse = true;
	const guarded = {
		getItem: store.getItem,
		setItem(key: string, value: string) {
			if (refuse && key === 'rb.corrupt.history.hard')
				throw new Error('QuotaExceededError');
			store.setItem(key, value);
		},
		removeItem: store.removeItem,
	};
	const save = openSave(guarded);
	const r = record(20_803, [1]);
	save.addDay('hard', r);
	assert.equal(store.data.get('rb.history.hard'), junk);
	assert.equal(save.mode, 'memory');
	assert.deepEqual(save.history('hard'), [r]);
	refuse = false;
	save.setSettings({ crt: false });
	assert.equal(store.data.get('rb.corrupt.history.hard'), junk);
	assert.deepEqual(JSON.parse(store.data.get('rb.history.hard') ?? ''), [r]);
	assert.equal(save.mode, 'ok');
});
test('a migration that returns anything but text for a key changes nothing', () => {
	const init = { 'rb.meta': '{"v":1}', 'rb.history.hard': '[]' };
	const store = memoryStore(init);
	const save = openSave(store, {
		schema: 2,
		migrations: [
			{ from: 1, apply: (d) => ({ ...d, 'rb.history.hard': [] as never }) },
		],
	});
	assert.equal(save.mode, 'readonly');
	assert.deepEqual(dump(store), init);
});
test('the version mark is written last, after every migrated key', () => {
	const store = memoryStore({
		'rb.meta': '{"v":1}',
		'rb.settings': '{"sound":"on"}',
		'rb.history.hard': '[]',
	});
	let refuse = true;
	const guarded = {
		getItem: store.getItem,
		setItem(key: string, value: string) {
			if (refuse && key === 'rb.history.hard')
				throw new Error('QuotaExceededError');
			store.setItem(key, value);
		},
		removeItem: store.removeItem,
	};
	const save = openSave(guarded, {
		schema: 2,
		migrations: [
			{
				from: 1,
				apply: (d) => ({
					...d,
					'rb.settings': '{"sound":"muted"}',
					'rb.history.hard': '[{"x":1}]',
				}),
			},
		],
	});
	assert.equal(store.data.get('rb.meta'), '{"v":1}');
	assert.equal(save.mode, 'memory');
	refuse = false;
	save.setSettings({ crt: false });
	assert.equal(store.data.get('rb.meta'), '{"v":2}');
	assert.equal(store.data.get('rb.history.hard'), '[{"x":1}]');
	assert.equal(save.mode, 'ok');
});
test('a version mark above the current one, whole or not, is a newer version', () => {
	for (const meta of ['{"v":1.5}', '{"v":1e400}', '{"v":99}']) {
		const init = { 'rb.meta': meta, 'rb.settings': '{"sound":"on"}' };
		const store = memoryStore(init);
		const save = openSave(store);
		save.setSettings({ crt: false });
		assert.equal(save.mode, 'readonly', meta);
		assert.deepEqual(dump(store), init, meta);
	}
	for (const meta of ['5', '[2]', '{"v":"1"}', '{"v":0}', '{"v":-3}']) {
		assert.equal(openSave(memoryStore({ 'rb.meta': meta })).mode, 'ok', meta);
	}
});
test('history with an entry that fails the check is backed up before it is replaced', () => {
	const good = record(20_801, [1]);
	const later = record(20_802, [2]);
	const text = JSON.stringify([good, { day: 'x' }]);
	const store = memoryStore({ 'rb.meta': '{"v":1}', 'rb.history.hard': text });
	const save = openSave(store);
	assert.deepEqual(save.history('hard'), [good]);
	assert.equal(store.data.get('rb.corrupt.history.hard'), text);
	save.addDay('hard', later);
	assert.equal(store.data.get('rb.corrupt.history.hard'), text);
	assert.deepEqual(JSON.parse(store.data.get('rb.history.hard') ?? ''), [
		good,
		later,
	]);
});

test('the first record of a day stands when two saves share a store', () => {
	const store = memoryStore();
	const a = openSave(store);
	const b = openSave(store);
	a.addDay('standard', record(5, [1, 1]));
	b.addDay('standard', record(5, [0, 0]));
	const stored: unknown = JSON.parse(
		store.data.get('rb.history.standard') ?? '[]',
	);
	assert.deepEqual(stored, [record(5, [1, 1])]);
	assert.deepEqual(b.history('standard'), [record(5, [1, 1])]);
});

test('a finished round replaces the record it was closed with, and never the other way round', () => {
	const store = memoryStore();
	const stored = () =>
		JSON.parse(store.data.get('rb.history.standard') ?? '[]');
	const cut = record(5, [3, 2, 0], { closed: true });
	const whole = record(5, [3, 2, 4]);
	const tab = openSave(store);
	openSave(store).addDay('standard', cut);
	tab.addDay('standard', whole);
	assert.deepEqual(stored(), [whole]);
	assert.deepEqual(tab.history('standard'), [whole]);
	openSave(store).addDay('standard', cut);
	assert.deepEqual(stored(), [whole]);
});

test('a save that opened earlier adds to what is stored, not to its own copy', () => {
	const store = memoryStore();
	const a = openSave(store);
	const b = openSave(store);
	a.addDay('standard', record(5, [1]));
	b.addDay('standard', record(6, [2]));
	const stored: unknown = JSON.parse(
		store.data.get('rb.history.standard') ?? '[]',
	);
	assert.deepEqual(stored, [record(5, [1]), record(6, [2])]);
	assert.deepEqual(b.history('standard'), [record(5, [1]), record(6, [2])]);
});
