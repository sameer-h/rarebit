import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { pageFlags } from '../../src/ui/pictures.ts';

test('page flags are read from the address and junk is ignored', () => {
	assert.deepEqual(pageFlags(''), {
		pictures: false,
		keyboard: 0,
		script: null,
		state: null,
	});
	assert.deepEqual(
		pageFlags(
			'?pictures=1&keyboard=336&script=standard-clean&state=reveal',
			'127.0.0.1',
		),
		{
			pictures: true,
			keyboard: 336,
			script: 'standard-clean',
			state: 'reveal',
		},
	);
	assert.deepEqual(pageFlags('?pictures=yes&keyboard=-5&script=../x&state='), {
		pictures: false,
		keyboard: 0,
		script: null,
		state: null,
	});
	assert.equal(pageFlags('?keyboard=1e9', '127.0.0.1').keyboard, 0);
	assert.equal(pageFlags('?keyboard=33.5', '127.0.0.1').keyboard, 0);
});

test('a script runs only on this machine: the flag is ignored on any other host', () => {
	const search = '?script=standard-clean&pictures=1';
	for (const host of ['127.0.0.1', 'localhost', '[::1]'])
		assert.equal(pageFlags(search, host).script, 'standard-clean', host);
	for (const host of [
		'',
		'example.com',
		'192.168.1.20',
		'127.0.0.1.example.com',
		'localhost.example.com',
		'LOCALHOST.evil.example',
	])
		assert.equal(pageFlags(search, host).script, null, host);
	assert.equal(pageFlags(search).script, null);
	assert.equal(pageFlags(search, 'example.com').pictures, true);
});

test('a keyboard height from the address is honoured only on this machine', () => {
	assert.equal(pageFlags('?keyboard=336', '127.0.0.1').keyboard, 336);
	for (const host of ['example.com', '192.168.1.20'])
		assert.equal(pageFlags('?keyboard=336', host).keyboard, 0, host);
	assert.equal(pageFlags('?keyboard=336').keyboard, 0);
	for (const file of [
		'src/dev/layout/Layout.tsx',
		'src/ui/game/RoundPage.tsx',
	]) {
		const flat = readFileSync(file, 'utf8').replace(/\s+/g, '');
		assert.ok(
			flat.includes(
				'pageFlags(window.location.search,window.location.hostname)',
			),
			file,
		);
	}
});
