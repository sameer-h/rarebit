import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { presets, startPreset } from '../../themes/rarebit/tunes/presets.ts';

test('the game starts on the soft preset, with its drums 3 dB under the others', () => {
	assert.equal(startPreset, 'soft');
	assert.equal(presets.soft.drumsDb, -3);
	assert.equal(presets.chip.drumsDb, 0);
	assert.equal(presets.glass.drumsDb, 0);
});

test('the audition page starts its engine and its preset choice from the same value', () => {
	const src = readFileSync('src/dev/audition/Audition.tsx', 'utf8');
	assert.match(
		src,
		/new AudioEngine\(createContext, groove, presets, startPreset\)/,
	);
	assert.match(src, /useState<PresetName>\(startPreset\)/);
});
