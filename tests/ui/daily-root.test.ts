import assert from 'node:assert/strict';
import test from 'node:test';
import type { DailyPorts } from '../../src/content/daily.ts';

const fresh = (n: string) => import(`../../src/ui/game/dailyRoot.ts?${n}`);

function recording() {
	const asked: string[] = [];
	const ports: DailyPorts = {
		bytes: async (path) => {
			asked.push(path);
			return null;
		},
		gunzip: async (bytes) => bytes,
	};
	return { asked, ports };
}

test('with no call, the content source reads d/', async () => {
	const { gameContent } = await fresh('default');
	const { asked, ports } = recording();
	await gameContent(ports).play('standard', 20_805);
	assert.deepEqual(asked, ['d/2026-12-18/standard.play.bin']);
});

test('the root that is set is the one the content source is built with', async () => {
	const { readDailyFrom, gameContent } = await fresh('set');
	readDailyFrom('t');
	const { asked, ports } = recording();
	await gameContent(ports).play('hard', 20_805);
	assert.deepEqual(asked, ['t/2026-12-18/hard.play.bin']);
});

test('the root cannot change once the game has its content', async () => {
	const { readDailyFrom, gameContent } = await fresh('late');
	gameContent(recording().ports);
	assert.throws(() => readDailyFrom('t'), /already made/);
});
