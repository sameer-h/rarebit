import assert from 'node:assert/strict';
import test from 'node:test';
import { FAR_S, keepHearing, NEAR_S } from '../../src/ui/game/earshot.ts';
import type { SeenDoc, SeenWin } from '../../src/ui/game/seen.ts';

function page(
	opts: {
		state?: string;
		phone?: boolean;
		line?: boolean;
		engine?: boolean;
	} = {},
) {
	const on = new Map<string, () => void>();
	const calls: string[] = [];
	const sent: string[] = [];
	const doc: SeenDoc = {
		visibilityState: opts.state ?? 'visible',
		addEventListener: (type, fn) => on.set(type, fn),
		removeEventListener: () => {},
	};
	const win: SeenWin = {
		addEventListener: (type, fn) => on.set(type, fn),
		removeEventListener: () => {},
	};
	const line: { postMessage(m: string): void; onmessage: (() => void) | null } =
		{ postMessage: (m) => sent.push(m), onmessage: null };
	const engine = {
		onHidden: () => calls.push('quiet'),
		onVisible: () => calls.push('sound'),
		lookAhead: (s: number) => calls.push(`ahead ${s}`),
	};
	keepHearing(
		doc,
		win,
		opts.line === false ? null : line,
		() => opts.phone ?? false,
		() => (opts.engine === false ? null : engine),
	);
	const show = (state: string) => {
		doc.visibilityState = state;
		on.get('visibilitychange')?.();
	};
	return { calls, sent, line, show, focus: () => on.get('focus')?.() };
}

const taken = (list: string[]) => list.splice(0);

test('on a computer the music plays on while the page is hidden, booked further ahead', () => {
	const p = page();
	taken(p.calls);
	p.show('hidden');
	assert.deepEqual(taken(p.calls), [`ahead ${FAR_S}`]);
	p.show('visible');
	assert.deepEqual(taken(p.calls), [`ahead ${NEAR_S}`, 'sound']);
	assert.ok(FAR_S >= 2.5, 'a hidden page may be woken only once a second');
	assert.equal(NEAR_S, 0.3);
});

test('a phone goes quiet when the page is hidden and comes back when it is shown', () => {
	const p = page({ phone: true });
	taken(p.calls);
	p.show('hidden');
	assert.deepEqual(taken(p.calls), ['quiet']);
	p.show('visible');
	assert.ok(taken(p.calls).includes('sound'));
});

test('without a line to the other pages a hidden page goes quiet, so two never sound at once', () => {
	const p = page({ line: false });
	taken(p.calls);
	p.show('hidden');
	assert.deepEqual(taken(p.calls), ['quiet']);
});

test('only the page looked at last sounds: it says so, and the others go quiet', () => {
	const p = page();
	assert.equal(taken(p.sent).length, 1, 'a page that opens in front says so');
	p.show('hidden');
	assert.deepEqual(taken(p.sent), [], 'a page left behind does not');
	taken(p.calls);
	p.line.onmessage?.();
	assert.deepEqual(taken(p.calls), ['quiet']);
	p.show('visible');
	assert.equal(taken(p.sent).length, 1);
	assert.ok(taken(p.calls).includes('sound'));
	p.line.onmessage?.();
	taken(p.calls);
	p.focus();
	assert.ok(
		taken(p.calls).includes('sound'),
		'two windows side by side: a press in one brings its sound back',
	);
	assert.equal(taken(p.sent).length, 1);
});

test('a page opened behind another says nothing until it is seen, and one with no sound yet still says it is there', () => {
	const behind = page({ state: 'hidden' });
	assert.deepEqual(behind.sent, []);
	behind.focus();
	assert.deepEqual(behind.sent, [], 'focus on a hidden page changes nothing');
	behind.show('visible');
	assert.equal(behind.sent.length, 1);
	const silent = page({ engine: false });
	assert.equal(silent.sent.length, 1);
	silent.show('hidden');
	silent.line.onmessage?.();
	silent.show('visible');
	assert.deepEqual(silent.calls, []);
});
