import { readFileSync } from 'node:fs';
import { runInThisContext } from 'node:vm';

export type Rgb = [number, number, number];
export type Lab = [number, number, number];
export type Pose = Record<string, number>;
export type OracleLayer = { w: number; h: number; px: Uint8Array };
export type OracleRamp = { a: number; n: number };
export type OracleFrameBox = {
	vw: number;
	vh: number;
	vy: number;
	back: number;
};
export type OraclePlan = {
	lo: Uint8Array;
	hi: Uint8Array;
	mix: Float32Array;
	chosen: number[] | null;
};
export type OracleBird = {
	x: number;
	y: number;
	fly: boolean;
	wing: number;
	vx: number;
	vy: number;
	home: number;
};
export type OracleSpark = {
	x: number;
	y: number;
	vx: number;
	vy: number;
	life: number;
	age: number;
	c: number;
};
export type OracleRabbitState = { x: number; y: number; pose: Pose | null };
export type OracleBloom = {
	wx: number;
	wy: number;
	age: number;
	to: number;
	from: number;
};
export type OracleComposeState = {
	cam: number;
	t: number;
	lamp: (i: number) => number | null | undefined;
	glow?: unknown;
	rabbit: { x: number; y: number; pose: unknown } | null;
	birds: readonly Pick<OracleBird, 'x' | 'y' | 'fly' | 'wing'>[];
	sparks: readonly Pick<OracleSpark, 'x' | 'y' | 'c'>[];
};
export type OracleBloomRadius = { x: number; y: number; r: number; to: number };

export interface OracleWire {
	PAL: Rgb[];
	SLOT: Record<string, number>;
	RAMP: Record<string, OracleRamp>;
	RAMP_OF: (string | undefined)[];
	LEVELS: string[];
	WORLD: Record<
		'sky' | 'clouds' | 'far' | 'near' | 'line' | 'front',
		OracleLayer
	> & { mid: OracleLayer & { chimneys: [number, number][] } };
	STAGES: (number[] | null)[];
	PLANS: OraclePlan[];
	NONE: number;
	H: number;
	SHORE: number;
	SUN: number;
	BACK_W: number;
	POLE_COUNT: number;
	POLE_TOP: number;
	ARM_Y: number;
	FRONT_H: number;
	POLE_X: (i: number) => number;
	bayer: (x: number, y: number) => number;
	clamp: (v: number, lo: number, hi: number) => number;
	gauss: (d: number, s: number) => number;
	hash: (x: number, y: number, s: number) => number;
	vnoise: (x: number, y: number, s: number) => number;
	fbm: (x: number, y: number, s: number, oct: number) => number;
	pick: (name: string, v: number, x: number, y: number) => number;
	shift: (idx: number, by: number) => number;
	toLab: (rgb: Rgb) => Lab;
	fromLab: (lab: Lab) => Rgb;
	mixLab: (a: Lab, b: Lab, t: number) => Lab;
	meadowTop: (x: number) => number;
	trackY: (x: number) => number;
	sag: (xa: number, xb: number, y: number, s: number, x: number) => number;
	frameOf: (vw: number, vh: number) => OracleFrameBox;
	cycle: (t: number) => Rgb[];
	compose: (f: OracleFrameBox, st: OracleComposeState) => Uint8Array;
	toRGBA: (
		f: OracleFrameBox,
		idx: Uint8Array,
		pal: Rgb[],
		depth: number,
		bloom: OracleBloomRadius | null,
		rgba: Uint8Array,
	) => Uint8Array;
}

export interface OracleRabbit {
	draw: (
		put: (x: number, y: number, c: string) => void,
		x: number,
		y: number,
		pose: Pose,
	) => void;
	seated: () => Pose;
	idle: (tMs: number) => Pose;
	hop: (u: number) => { travel: number; lift: number; pose: Pose };
	settle: (v: number) => Pose;
}

export interface OracleState {
	f: OracleFrameBox;
	t: number;
	auto: boolean;
	mode: string;
	pole: number;
	bits: number;
	lights: number;
	hopMs: number;
	cam: number;
	depth: number;
	dusk: { age: number } | null;
	bloom: OracleBloom | null;
	hop: { from: number; level: number; u: number } | null;
	queue: number[];
	settle: { v: number } | null;
	lamps: (number | null)[];
	litAt: number[];
	rabbit: OracleRabbitState;
	sparks: OracleSpark[];
	birds: OracleBird[];
}

export interface OracleDemo {
	create: (
		vw: number,
		vh: number,
	) => {
		S: OracleState;
		step: (dt: number) => void;
		render: (
			rgba: Uint8ClampedArray | Uint8Array,
		) => Uint8ClampedArray | Uint8Array;
		press: (n: number, label?: string) => boolean;
		restart: () => void;
		frame: OracleFrameBox;
	};
}

export interface Oracle {
	Wire: OracleWire;
	Rabbit: OracleRabbit;
	WireDemo: OracleDemo;
}

const DIR = 'tests/fixtures/scene/sketch';
const PLANS_EXPORT = {
	from: 'Object.assign(W, { frameOf',
	to: 'Object.assign(W, { PLANS, frameOf',
};

let loaded: Oracle | undefined;

export function loadOracle(): Oracle {
	if (loaded) return loaded;
	for (const name of ['scene.js', 'rabbit.js', 'runtime.js', 'demo.js']) {
		let text = readFileSync(`${DIR}/${name}`, 'utf8');
		if (name === 'runtime.js') {
			if (!text.includes(PLANS_EXPORT.from))
				throw new Error('runtime.js export line not found');
			text = text.replace(PLANS_EXPORT.from, PLANS_EXPORT.to);
		}
		runInThisContext(text, { filename: `${DIR}/${name}` });
	}
	const g = globalThis as unknown as Oracle;
	loaded = { Wire: g.Wire, Rabbit: g.Rabbit, WireDemo: g.WireDemo };
	return loaded;
}
