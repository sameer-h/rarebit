import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { walk } from './helpers.ts';
import { loadOracle } from './oracle.ts';

const SHA: Record<string, string> = {
	'scene.js':
		'76be5854696fe84877471b9d3e4b2de14a5d09cd8c822afeddafce22b39fa72e',
	'rabbit.js':
		'1dc62f1c113454833e8a7032b2f40a50c70ea4fc9a12d969064c747775e03abf',
	'runtime.js':
		'c517e825650a5074f642e6d7890724ca0c963377cc156d194460ca91b8fc8c1a',
	'demo.js': 'b94f2526f73298f961d51ef3f0ea8236aa829841b8880b5dd76d22680987813d',
};
const PAGE_FILES = [
	'src/scene/SceneCanvas.tsx',
	'src/scene/gl/renderer.ts',
	'src/scene/load.ts',
];

test('the frozen sketch is byte for byte the approved one', () => {
	for (const [name, want] of Object.entries(SHA)) {
		const bytes = readFileSync(`tests/fixtures/scene/sketch/${name}`);
		assert.equal(createHash('sha256').update(bytes).digest('hex'), want, name);
	}
	assert.match(
		readFileSync('biome.json', 'utf8'),
		/"!tests\/fixtures\/scene\/sketch"/,
	);
});
test('the sketch loads once, and is the size this plan was written against', () => {
	const { Wire, Rabbit, WireDemo } = loadOracle();
	assert.equal(loadOracle().Wire, Wire);
	assert.equal(Wire.PAL.length, 242);
	assert.equal(Wire.POLE_COUNT, 14);
	assert.deepEqual(
		[
			Wire.WORLD.near.w,
			Wire.WORLD.near.h,
			Wire.WORLD.front.w,
			Wire.WORLD.front.h,
		],
		[2200, 422, 3300, 46],
	);
	assert.deepEqual(
		Wire.STAGES[2],
		[63, 177, 55, 70, 60, 62, 136, 67, 201, 51, 154, 58, 94, 150, 159, 165],
	);
	assert.equal(Wire.PLANS.length, 3);
	assert.equal(Wire.PLANS[2]?.lo.length, 242);
	assert.equal(Rabbit.hop(0).lift, 0);
	assert.equal(typeof WireDemo.create, 'function');
});
test('scene code keeps away from ambient time, randomness and the page, except in three named files', () => {
	const files = walk(['src/scene'], /\.tsx?$/);
	for (const [file, text] of files) {
		assert.doesNotMatch(text, /Math\.random|Date\.now|new Date\(/, file);
		assert.doesNotMatch(text, /from\s+'[^']*\/(tools|tests)\//, file);
		if (!PAGE_FILES.includes(file))
			assert.doesNotMatch(
				text,
				/\b(window|document|navigator|performance|localStorage|requestAnimationFrame|setTimeout|setInterval|fetch)\b/,
				file,
			);
	}
	for (const [file, text] of walk(['src', 'themes', 'tools'], /\.tsx?$/))
		assert.doesNotMatch(text, /fixtures\/scene\/sketch/, file);
});
