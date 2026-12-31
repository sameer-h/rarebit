import type { Model } from './model.ts';

export interface Moment {
	name: string;
	vw: number;
	vh: number;
	poleAt?: number;
	above?: number;
	play(model: Model): void;
}

const FRAME = 1000 / 60;

function run(model: Model, ms: number): void {
	const steps = Math.ceil(ms / FRAME - 1e-9);
	for (let i = 0; i < steps; i++) model.step(FRAME);
}

function night(model: Model, round: 'standard' | 'hard', ms: number): void {
	model.home();
	run(model, 600);
	model.begin(round);
	run(model, ms);
}

function afterAnswer(model: Model, bits: number, ms: number): void {
	model.answer(bits);
	run(model, ms);
}

function toFourBits(model: Model): void {
	night(model, 'standard', 1200);
	afterAnswer(model, 2, 3000);
}

function toSixteen(model: Model): void {
	toFourBits(model);
	afterAnswer(model, 2, 3000);
}

function toFull(model: Model): void {
	toSixteen(model);
	afterAnswer(model, 4, 3000);
}

const WIDE = { vw: 640, vh: 360 };
const PHONE = { vw: 195, vh: 422 };

export const MOMENTS: readonly Moment[] = [
	{
		name: 'home',
		...WIDE,
		play(model) {
			model.home();
			run(model, 2400);
		},
	},
	{
		name: 'home-phone',
		...PHONE,
		play(model) {
			model.home();
			run(model, 2400);
		},
	},
	{
		name: 'nightfall',
		...WIDE,
		play(model) {
			night(model, 'standard', 500);
		},
	},
	{
		name: 'night-two',
		...WIDE,
		play(model) {
			night(model, 'standard', 1200);
		},
	},
	{ name: 'night-four', ...WIDE, play: toFourBits },
	{ name: 'sixteen', ...WIDE, play: toSixteen },
	{ name: 'full', ...WIDE, play: toFull },
	{
		name: 'mid-hop',
		...WIDE,
		play(model) {
			toSixteen(model);
			afterAnswer(model, 3, 200);
		},
	},
	{
		name: 'spreading',
		...WIDE,
		play(model) {
			toSixteen(model);
			model.answer(4);
			for (let i = 0; i < 100000; i++) {
				model.step(FRAME);
				if (model.s.bloom !== null && model.s.bloom.to === 3) break;
			}
			if (model.s.bloom === null || model.s.bloom.to !== 3)
				throw new Error('the stage never spread');
			run(model, 450);
		},
	},
	{
		name: 'lit-line',
		...WIDE,
		play(model) {
			toFull(model);
			afterAnswer(model, 4, 3000);
		},
	},
	{
		name: 'hard-two',
		...WIDE,
		play(model) {
			night(model, 'hard', 1200);
		},
	},
	{
		name: 'hard-four',
		...WIDE,
		play(model) {
			night(model, 'hard', 1200);
			afterAnswer(model, 2, 3000);
		},
	},
	{
		name: 'second-stretch-closing',
		...WIDE,
		play(model) {
			model.restore('standard', [8, 7]);
			afterAnswer(model, 1, 100);
		},
	},
	{
		name: 'second-stretch',
		...WIDE,
		play(model) {
			model.restore('standard', [8, 7]);
			afterAnswer(model, 2, 3000);
		},
	},
	{
		name: 'restored',
		...WIDE,
		play(model) {
			model.restore('hard', [3, 0, 6]);
			run(model, 500);
		},
	},
	{
		name: 'reduced',
		...WIDE,
		play(model) {
			model.setReduced(true);
			model.home();
			model.begin('standard');
			afterAnswer(model, 5, 3000);
		},
	},
	{
		name: 'phone-night',
		...PHONE,
		play(model) {
			night(model, 'standard', 1200);
			afterAnswer(model, 3, 3000);
		},
	},
	{
		name: 'phone-low',
		...PHONE,
		poleAt: 0.8,
		above: 150,
		play(model) {
			night(model, 'standard', 1200);
			afterAnswer(model, 6, 3000);
		},
	},
];
