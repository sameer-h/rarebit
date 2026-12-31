import assert from 'node:assert/strict';
import test from 'node:test';
import {
	type SeenDoc,
	type SeenWin,
	whenSeen,
} from '../../src/ui/game/seen.ts';

function fakes(state: string) {
	const doc = new Map<string, Set<() => void>>();
	const win = new Map<string, Set<() => void>>();
	const reg = (m: Map<string, Set<() => void>>) => ({
		addEventListener(type: string, fn: () => void) {
			const set = m.get(type) ?? new Set<() => void>();
			m.set(type, set);
			set.add(fn);
		},
		removeEventListener(type: string, fn: () => void) {
			m.get(type)?.delete(fn);
		},
	});
	const d: SeenDoc & { visibilityState: string } = {
		visibilityState: state,
		hasFocus: () => true,
		...reg(doc),
	};
	const w: SeenWin = reg(win);
	const fire = (m: Map<string, Set<() => void>>, type: string) => {
		for (const fn of [...(m.get(type) ?? [])]) fn();
	};
	const left = () =>
		[...doc.values(), ...win.values()].reduce((n, s) => n + s.size, 0);
	return { d, w, doc, win, fire, left };
}

test('it runs at once when the page is not hidden, and listens to nothing', () => {
	const f = fakes('visible');
	let runs = 0;
	whenSeen(f.d, f.w, () => runs++);
	assert.equal(runs, 1);
	assert.equal(f.left(), 0);
});

test('it does not run while hidden, and a change that leaves it hidden does not run it', () => {
	const f = fakes('hidden');
	let runs = 0;
	whenSeen(f.d, f.w, () => runs++);
	assert.equal(runs, 0);
	f.fire(f.doc, 'visibilitychange');
	assert.equal(runs, 0);
});

test('each of the four signals runs it, once, and leaves no listener', () => {
	const signals: Array<['doc' | 'win', string]> = [
		['doc', 'visibilitychange'],
		['win', 'focus'],
		['win', 'pointerdown'],
		['win', 'keydown'],
	];
	for (const [where, type] of signals) {
		const f = fakes('hidden');
		let runs = 0;
		whenSeen(f.d, f.w, () => runs++);
		f.d.visibilityState = 'visible';
		f.fire(where === 'doc' ? f.doc : f.win, type);
		f.fire(f.doc, 'visibilitychange');
		f.fire(f.win, 'focus');
		assert.equal(runs, 1);
		assert.equal(f.left(), 0);
	}
});
