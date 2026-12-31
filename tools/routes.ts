import { isPublic } from './pages.ts';

export type Route = { path: string; marker: string; public?: true };

// Every page the smoke test fetches.
export const ROUTES: Route[] = [
	{ path: '/', marker: 'id="root"', public: true },
	{ path: '/standard/', marker: 'id="standard-root"', public: true },
	{ path: '/hard/', marker: 'id="hard-root"', public: true },
	{ path: '/about/', marker: 'id="about-root"', public: true },
	{ path: '/404.html', marker: 'id="notfound-root"', public: true },
	{ path: '/review.html', marker: 'id="review-root"' },
	{ path: '/gallery.html', marker: 'id="gallery-root"' },
	{ path: '/audition.html', marker: 'id="audition-root"' },
	{ path: '/world.html', marker: 'id="world-root"' },
	{ path: '/layout.html', marker: 'id="layout-root"' },
];

export function routesFor(env: Record<string, string | undefined>): Route[] {
	return isPublic(env) ? ROUTES.filter((r) => r.public) : ROUTES;
}
