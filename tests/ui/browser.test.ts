import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { openSave } from '../../src/core/save.ts';
import { browserClock, browserStore } from '../../src/ui/game/browser.ts';

test('the browser clock has a wall time, a monotonic time and one session per page load', () => {
	const clock = browserClock();
	const a = clock.now();
	const b = clock.now();
	assert.equal(a.session, b.session);
	assert.ok(b.mono >= a.mono);
	assert.ok(Math.abs(a.wall - Date.now()) < 1000);
	assert.notEqual(browserClock().now().session, a.session);
	assert.doesNotMatch(
		readFileSync('src/ui/game/browser.ts', 'utf8'),
		/randomUUID/,
	);
});

test('where there is no storage, the game still opens and says it is not saving', () => {
	const save = openSave(browserStore());
	assert.equal(save.mode, 'memory');
	save.setSettings({ crt: false });
	assert.equal(save.settings().crt, false);
});
