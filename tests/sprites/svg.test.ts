import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseSprite } from '../../tools/sprites/spr.ts';
import { frameToPaths, spriteSheetSvg } from '../../tools/sprites/svg.ts';

const tiny = 'sprite t\nsize 2x2\nanchor 0,1\nframe f\nk5k5\n..k3\n';
test('one merged path per slot, runs as rectangles', () => {
	const f = parseSprite(tiny).frames[0];
	assert.ok(f);
	assert.deepEqual(frameToPaths(f), [
		{ slot: 'k5', d: 'M0 0h2v1h-2z' },
		{ slot: 'k3', d: 'M1 1h1v1h-1z' },
	]);
});
test('sheet has one symbol per frame with token fills', () => {
	const svg = spriteSheetSvg([parseSprite(tiny)]);
	assert.match(svg, /<symbol id="spr-t-f" viewBox="0 0 2 2"/);
	assert.match(svg, /fill="var\(--k5\)"/);
	assert.match(svg, /shape-rendering="crispEdges"/);
	assert.doesNotMatch(svg, /#[0-9a-f]{6}/i);
});
