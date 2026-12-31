import assert from 'node:assert/strict';
import { test } from 'node:test';
import { walk } from '../scene/helpers.ts';

test('the game layer is plain logic: no React, no page, no clock of its own', () => {
	const files = walk(['src/game'], /\.tsx?$/);
	assert.ok(files.length > 0);
	for (const [file, text] of files) {
		assert.doesNotMatch(
			text,
			/\b(window|document|navigator|performance|localStorage|requestAnimationFrame|setTimeout|setInterval|fetch)\b/,
			file,
		);
		for (const part of ['Date.now', 'new Date(', 'Math.random', "from 'react'"])
			assert.ok(!text.includes(part), `${file}: ${part}`);
		assert.doesNotMatch(file, /\.tsx$/);
	}
});
