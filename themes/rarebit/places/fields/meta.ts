import { sag } from '../../../../src/scene/math.ts';
import type { PlaceMeta } from '../../../../src/scene/place.ts';

const poles = { x0: 130, gap: 120, count: 17, top: 176, arm: 184 };
const arc = 30;

const birdAt = (pole: number, dx: number): [number, number, number] => {
	const a = poles.x0 + poles.gap * pole;
	const x = a + dx;
	return [
		x,
		Math.round(sag(a, a + poles.gap, poles.arm - 3, 12, x + 13)) - 1,
		pole,
	];
};

export const fieldsMeta: PlaceMeta = {
	id: 'fields',
	height: 422,
	shore: 242,
	sun: 430,
	backWidth: 720,
	size: {
		sky: { w: 720, h: 422 },
		clouds: { w: 800, h: 244 },
		far: { w: 800, h: 422 },
		mid: { w: 1160, h: 422 },
		near: { w: 2200, h: 422 },
		line: { w: 2200, h: 422 },
		front: { w: 3300, h: 46 },
	},
	poles,
	span: 16,
	seat: { dx: -5, dy: -2 },
	arc,
	lantern: { dx: 14, dy: 11 },
	parallax: { clouds: 0.07, far: 0.04, mid: 0.3, front: 1.6 },
	cloudDrift: 0.0016,
	birds: [
		birdAt(2, 38),
		birdAt(2, 45),
		birdAt(3, 70),
		birdAt(5, 30),
		birdAt(5, 37),
		birdAt(5, 44),
		birdAt(7, 60),
		birdAt(9, 52),
		birdAt(9, 59),
		birdAt(11, 40),
	],
	glitter: { rows: 47, ramp: 'shim' },
	smoke: { ramp: 'smoke' },
	fireflies: { count: 60, top: 284, band: 70, ramp: 'fly' },
	night: {
		sky: [0.6, 0.34],
		cloud: [0.56, 0.3],
		far: [0.3, 0.16],
		ridge: [0.18, 0.16],
		city: [0.08, 0.1],
		hill: [0.06, 0.3],
		grass: [0.03, 0.36],
		leaf: [0.02, 0.22],
		wood: [0.02, 0.2],
		wall: [0.05, 0.2],
		road: [0.1, 0.2],
		petal: [0.3, 0],
		smoke: [0.45, 0],
		shim: [0.8, 0],
	},
};
