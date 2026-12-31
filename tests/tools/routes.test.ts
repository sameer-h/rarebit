import assert from 'node:assert/strict';
import test from 'node:test';
import { ROUTES } from '../../tools/routes.ts';

test('routes start with / and carry a marker; home is first', () => {
	assert.deepEqual(ROUTES[0], {
		path: '/',
		marker: 'id="root"',
		public: true,
	});
	for (const r of ROUTES) {
		assert.match(r.path, /^\//);
		assert.ok(r.marker.length > 0);
	}
});

test('gallery route is registered', () => {
	assert.ok(
		ROUTES.some(
			(r) => r.path === '/gallery.html' && r.marker === 'id="gallery-root"',
		),
	);
});

test('audition route is registered', () => {
	assert.ok(
		ROUTES.some(
			(r) => r.path === '/audition.html' && r.marker === 'id="audition-root"',
		),
	);
});
