import assert from 'node:assert/strict';
import { test } from 'node:test';
import { contrastRatio, hexToOklab, mixHex } from '../../tools/theme/colour.ts';

test('contrast ratio matches known pairs', () => {
	assert.ok(Math.abs(contrastRatio('#000000', '#ffffff') - 21) < 0.01);
	assert.ok(Math.abs(contrastRatio('#09100d', '#f4f0e3') - 16.9) < 0.1);
	assert.ok(Math.abs(contrastRatio('#09100d', '#839085') - 5.8) < 0.1);
	assert.ok(Math.abs(contrastRatio('#09100d', '#f5a420') - 9.4) < 0.1);
});
test('OKLab lightness', () => {
	assert.ok(Math.abs(hexToOklab('#f4f0e3').L - 0.955) < 0.005);
	assert.ok(Math.abs(hexToOklab('#09100d').L - 0.164) < 0.005);
});
test('mixHex blends each sRGB channel and rounds', () => {
	assert.equal(mixHex('#ffffff', '#000000', 0), '#ffffff');
	assert.equal(mixHex('#ffffff', '#000000', 1), '#000000');
	assert.equal(mixHex('#ffffff', '#000000', 0.14), '#dbdbdb');
	assert.equal(mixHex('#839085', '#09100d', 0.14), '#727e74');
});
