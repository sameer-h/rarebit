import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { EDGE4 } from '../../src/scene/depth.ts';
import { fragmentSource, VERTEX } from '../../src/scene/gl/shader.ts';
import { BAYER } from '../../src/scene/math.ts';

test('the shader looks pixels up by whole-number position, never blends, and shares its tables with the reference', () => {
	const source = fragmentSource();
	assert.match(source, /^#version 300 es\n/);
	assert.match(VERTEX, /^#version 300 es\n/);
	assert.doesNotMatch(source, /\btexture\(|\/\/|\/\*/);
	assert.ok(source.includes('texelFetch'));
	assert.ok(source.includes(`int[16](${BAYER.join(', ')})`));
	assert.ok(source.includes(`int[16](${EDGE4.join(', ')})`));
	const main = source.slice(source.indexOf('void main'));
	const order = [
		'uFront',
		'uOverlay',
		'uLights',
		'uLine',
		'uNear',
		'uMid',
		'uFar',
		'uClouds',
		'uSky',
	].map((name) => main.indexOf(name));
	assert.ok(
		order.every((at, i) => at > 0 && (i === 0 || at > (order[i - 1] ?? 0))),
		String(order),
	);
	assert.doesNotMatch(
		readFileSync('src/scene/gl/renderer.ts', 'utf8'),
		/LINEAR|generateMipmap/,
	);
});
