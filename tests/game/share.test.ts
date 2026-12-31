import assert from 'node:assert/strict';
import { test } from 'node:test';
import { afterShare, shareWay } from '../../src/game/share.ts';
import { strings } from '../../src/theme.ts';

test('sharing uses the share sheet, then the clipboard, then selects the text for copying by hand', () => {
	assert.equal(
		shareWay({ share: true, clipboard: true, secure: true }),
		'share',
	);
	assert.equal(
		shareWay({ share: false, clipboard: true, secure: true }),
		'copy',
	);
	assert.equal(
		shareWay({ share: false, clipboard: true, secure: false }),
		'select',
	);
	assert.equal(
		shareWay({ share: false, clipboard: false, secure: true }),
		'select',
	);
	const can = { clipboard: true, secure: true };
	const plain = { clipboard: true, secure: false };
	assert.deepEqual(afterShare('share', 'ok', can), {
		say: 'Shared.',
		next: null,
	});
	assert.deepEqual(afterShare('share', 'cancelled', can), {
		say: null,
		next: null,
	});
	assert.deepEqual(afterShare('share', 'failed', can), {
		say: null,
		next: 'copy',
	});
	assert.deepEqual(afterShare('share', 'failed', plain), {
		say: null,
		next: 'select',
	});
	assert.deepEqual(
		afterShare('share', 'failed', { clipboard: false, secure: true }),
		{ say: null, next: 'select' },
	);
	assert.deepEqual(afterShare('copy', 'ok', can), {
		say: 'Copied.',
		next: null,
	});
	assert.deepEqual(afterShare('copy', 'failed', can), {
		say: null,
		next: 'select',
	});
	assert.deepEqual(afterShare('select', 'ok', plain), {
		say: strings.summary.byHand,
		next: null,
	});
});
