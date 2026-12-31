import assert from 'node:assert/strict';
import test from 'node:test';
import type { SeenDoc, SeenWin } from '../../src/ui/game/seen.ts';
import {
	keepFresh,
	SETTLED_MS,
	takeTurns,
	WAIT_MS,
} from '../../src/ui/game/turns.ts';

function page(
	opts: {
		state?: string;
		focus?: boolean;
		phone?: boolean;
		holding?: boolean;
		age?: number;
	} = {},
) {
	const on = new Map<string, () => void>();
	const went: string[] = [];
	const waits: { run: () => void; ms: number }[] = [];
	const now = {
		focus: opts.focus ?? true,
		holding: opts.holding ?? false,
		age: opts.age ?? SETTLED_MS + 1,
	};
	const doc: SeenDoc = {
		visibilityState: opts.state ?? 'visible',
		hasFocus: () => now.focus,
		addEventListener: (type, fn) => on.set(type, fn),
		removeEventListener: () => {},
	};
	const win: SeenWin = {
		addEventListener: (type, fn) => on.set(type, fn),
		removeEventListener: () => {},
	};
	return {
		doc,
		win,
		now,
		went,
		waits,
		ports: {
			doc,
			win,
			phone: () => opts.phone ?? false,
			holding: () => now.holding,
			age: () => now.age,
			later: (run: () => void, ms: number) => waits.push({ run, ms }),
			reload: () => went.push('reload'),
			home: () => went.push('home'),
		},
		show(state: string) {
			doc.visibilityState = state;
			on.get('visibilitychange')?.();
		},
		focus() {
			now.focus = true;
			on.get('focus')?.();
		},
		wait() {
			for (const w of waits.splice(0)) w.run();
		},
	};
}

test('going back to an older tab takes the round over, even if that tab tries to save first', () => {
	const p = page({ state: 'hidden', focus: false });
	const lost = takeTurns(p.ports);
	lost();
	assert.deepEqual(p.went, [], 'a page nobody sees does nothing');
	p.show('visible');
	lost();
	p.focus();
	lost();
	p.wait();
	assert.deepEqual(p.went, ['reload']);
	const quick = page({ state: 'hidden' });
	const lostToo = takeTurns(quick.ports);
	quick.show('visible');
	lostToo();
	quick.wait();
	assert.deepEqual(quick.went, ['reload']);
});

test('an older window that only comes into view steps aside and takes nothing', () => {
	const p = page({ state: 'hidden', focus: false });
	const lost = takeTurns(p.ports);
	p.show('visible');
	lost();
	assert.deepEqual(p.went, []);
	assert.ok(p.waits.every((w) => w.ms === WAIT_MS));
	p.wait();
	assert.deepEqual(p.went, ['home']);
	p.focus();
	assert.deepEqual(p.went, ['home'], 'a page goes only once');
});

test('the page in use takes its round back, and two that both think so do not reload for ever', () => {
	const old = page();
	takeTurns(old.ports)();
	assert.deepEqual(old.went, ['reload']);
	const young = page({ age: 400 });
	takeTurns(young.ports)();
	young.wait();
	assert.deepEqual(young.went, ['home']);
});

test('a page beside the one in use steps aside when the round is taken', () => {
	const p = page({ focus: false });
	takeTurns(p.ports)();
	assert.deepEqual(p.went, []);
	p.wait();
	assert.deepEqual(p.went, ['home']);
});

test('on a phone the page in view is the page in use', () => {
	const p = page({ state: 'hidden', focus: false, phone: true });
	takeTurns(p.ports);
	p.show('visible');
	assert.deepEqual(p.went, ['reload']);
});

test('a page that holds its round stays, whatever happens around it', () => {
	const p = page({ holding: true });
	const lost = takeTurns(p.ports);
	p.show('hidden');
	p.show('visible');
	p.focus();
	lost();
	p.wait();
	assert.deepEqual(p.went, []);
	assert.deepEqual(p.waits, []);
	p.now.holding = false;
	p.now.focus = false;
	lost();
	p.now.holding = true;
	p.wait();
	assert.deepEqual(p.went, [], 'taken back while it waited');
});

test('Home loads again when a round has moved on since it was drawn', async () => {
	const p = page({ state: 'hidden' });
	let saved: string | null = 'opening';
	let open = () => {};
	const opened = new Promise<void>((done) => {
		open = done;
	});
	keepFresh({
		doc: p.doc,
		win: p.win,
		opened,
		mark: () => saved,
		reload: () => p.went.push('reload'),
	});
	p.show('visible');
	assert.deepEqual(p.went, [], 'nothing is drawn yet');
	p.show('hidden');
	saved = 'drawn';
	open();
	await opened;
	await Promise.resolve();
	p.show('visible');
	assert.deepEqual(p.went, [], 'what Home itself changed while opening counts');
	saved = null;
	p.focus();
	assert.deepEqual(p.went, [], 'a store that cannot be read says nothing');
	saved = 'played on in another window';
	p.focus();
	assert.deepEqual(p.went, ['reload']);
	p.show('hidden');
	assert.deepEqual(p.went, ['reload']);
	p.show('visible');
	assert.deepEqual(p.went, ['reload', 'reload']);
});
