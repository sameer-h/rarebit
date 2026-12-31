import assert from 'node:assert/strict';
import test from 'node:test';
import {
	checkScript,
	rootFor,
	runScript,
	SCRIPTS,
} from '../../src/game/script.ts';
import { gameHands, setup } from './helpers.ts';

test('every script plays to the outcome it states, through the game layer', async () => {
	assert.deepEqual(Object.keys(SCRIPTS).sort(), [
		'hard-clean',
		'standard-clean',
		'standard-mixed',
	]);
	for (const [name, script] of Object.entries(SCRIPTS)) {
		const t = setup();
		await t.game.open();
		await runScript(script, gameHands(t.game, script.round), async () => {});
		assert.deepEqual(checkScript(script, t.game.slot(script.round)), [], name);
		assert.deepEqual(t.game.slot(script.round).record?.bits, script.bits, name);
	}
});

test('a script whose outcome is wrong is reported, and an unfinished round is too', async () => {
	const script = SCRIPTS['standard-clean'];
	assert.ok(script);
	const t = setup();
	await t.game.open();
	assert.ok(checkScript(script, t.game.slot('standard')).length > 0);
	await runScript(script, gameHands(t.game, 'standard'), async () => {});
	assert.equal(
		checkScript(
			{ ...script, bits: [1, 1, 1, 1, 1, 2] },
			t.game.slot('standard'),
		).length,
		1,
	);
	assert.equal(
		checkScript({ ...script, glyphs: '▁▁▁▁▁▂' }, t.game.slot('standard'))
			.length,
		1,
	);
	assert.equal(
		checkScript({ ...script, relaxed: true }, t.game.slot('standard')).length,
		2,
	);
});

test('a page opened to run a script reads the test rounds, any other the day', () => {
	assert.equal(rootFor('standard-clean'), 't');
	assert.equal(rootFor('anything'), 't');
	assert.equal(rootFor(null), 'd');
});
