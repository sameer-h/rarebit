import { createFrameBuilder, type FrameData } from '../../scene/frame.ts';
import { createRenderer } from '../../scene/gl/renderer.ts';
import { loadPlace } from '../../scene/load.ts';
import { createModel } from '../../scene/model.ts';
import { MOMENTS } from '../../scene/moments.ts';
import { type World, worldOf } from '../../scene/place.ts';
import { renderFrame } from '../../scene/reference.ts';
import { scene } from '../../theme.ts';

const BROKEN = 999999;
const RUN_W = 640;
const RUN_H = 360;
const STEP = 1000 / 60;
const EVENT_LIMIT_MS = 2000;
const MIN_COMPARED = 40;

function differing(a: Uint8Array, b: Uint8Array): number {
	let n = 0;
	for (let i = 0; i < a.length; i += 4)
		if (
			a[i] !== b[i] ||
			a[i + 1] !== b[i + 1] ||
			a[i + 2] !== b[i + 2] ||
			a[i + 3] !== b[i + 3]
		)
			n++;
	return n;
}

async function compare(say: (line: string) => void): Promise<number> {
	const { meta, data, url } = scene.place;
	const pixels = await loadPlace(meta, data, url);
	if (!pixels) {
		say('the place could not be loaded');
		return BROKEN;
	}
	const world = worldOf(meta, data, pixels);
	const canvas = document.createElement('canvas');
	const problems: string[] = [];
	const renderer = createRenderer(canvas, world, (p) => problems.push(p));
	if (!renderer) {
		for (const p of problems) say(p);
		if (problems.length === 0)
			say('no WebGL2 context, or a layer wider than the largest texture');
		return BROKEN;
	}
	document.body.append(canvas);
	const gl = canvas.getContext('webgl2');
	let total = 0;
	let broken = false;
	try {
		for (const moment of MOMENTS) {
			const { vw, vh } = moment;
			const model = createModel({
				meta,
				actor: scene.actor,
				lantern: world.lantern,
				vw,
				vh,
			});
			const builder = createFrameBuilder(world, scene, vw, vh);
			if (moment.poleAt !== undefined)
				builder.focus(moment.poleAt, moment.above ?? 0);
			moment.play(model);
			const frame = builder.build(model);
			renderer.resize(vw, vh);
			renderer.draw(frame);
			const got = new Uint8Array(vw * vh * 4);
			renderer.read(got);
			const error = gl ? gl.getError() : -1;
			const want = renderFrame(world, frame, new Uint8Array(vw * vh * 4));
			const n = differing(got, want);
			total += n;
			say(`${moment.name}: ${n} differing pixels`);
			if (error !== 0) {
				say(`${moment.name}: WebGL error ${error} after drawing`);
				broken = true;
			}
			if (renderer.lost) {
				say(`${moment.name}: the context was lost`);
				broken = true;
			}
		}
	} catch (e) {
		renderer.dispose();
		throw e;
	}
	for (const p of problems) say(p);
	renderer.dispose();
	const run = await runPass(world, say);
	if (run === null) broken = true;
	else total += run;
	return broken ? BROKEN : total;
}

function waitFor(
	target: EventTarget,
	name: string,
	cause: () => void,
): Promise<boolean> {
	return new Promise((resolve) => {
		const done = (got: boolean) => {
			clearTimeout(timer);
			target.removeEventListener(name, onEvent);
			resolve(got);
		};
		const onEvent = () => done(true);
		const timer = setTimeout(() => done(false), EVENT_LIMIT_MS);
		target.addEventListener(name, onEvent);
		cause();
	});
}

async function runPass(
	world: World,
	say: (line: string) => void,
): Promise<number | null> {
	const canvas = document.createElement('canvas');
	canvas.width = RUN_W;
	canvas.height = RUN_H;
	const problems: string[] = [];
	const renderer = createRenderer(canvas, world, (p) => problems.push(p));
	if (!renderer) {
		for (const p of problems) say(p);
		say('run: no renderer');
		return null;
	}
	document.body.append(canvas);
	const gl = canvas.getContext('webgl2');
	const model = createModel({
		meta: world.meta,
		actor: scene.actor,
		lantern: world.lantern,
		vw: RUN_W,
		vh: RUN_H,
	});
	const builder = createFrameBuilder(world, scene, RUN_W, RUN_H);
	const got = new Uint8Array(RUN_W * RUN_H * 4);
	const want = new Uint8Array(RUN_W * RUN_H * 4);
	let failed = false;
	const against = (frame: FrameData): number => {
		renderer.read(got);
		renderFrame(world, frame, want);
		return differing(got, want);
	};
	let steps = 0;
	let compared = 0;
	let off = 0;
	const play = (count: number) => {
		for (let i = 0; i < count; i++) {
			model.step(STEP);
			steps += 1;
			const frame = builder.build(model);
			renderer.draw(frame);
			if (frame.lightsDirty === null && steps % 20 !== 0) continue;
			off += against(frame);
			compared += 1;
		}
	};
	model.home();
	model.begin('standard');
	play(72);
	model.answer(2);
	play(180);
	model.answer(2);
	play(180);
	model.answer(4);
	play(180);
	say(`run: ${off} differing pixels over ${compared} compared frames`);
	if (compared <= MIN_COMPARED) {
		say(
			`run: only ${compared} frames were compared, ${MIN_COMPARED + 1} are needed`,
		);
		failed = true;
	}
	const error = gl ? gl.getError() : -1;
	if (error !== 0) {
		say(`run: WebGL error ${error} after drawing`);
		failed = true;
	}
	if (renderer.lost) {
		say('run: the context was lost');
		failed = true;
	}
	let total = off;
	const lose = gl ? gl.getExtension('WEBGL_lose_context') : null;
	if (!lose) say('lost context: not tested here');
	else if (
		!(await waitFor(canvas, 'webglcontextlost', () => lose.loseContext())) ||
		!(await waitFor(canvas, 'webglcontextrestored', () =>
			lose.restoreContext(),
		))
	) {
		say('lost context: no event (not tested here)');
	} else {
		const frame = builder.build(model);
		renderer.draw(frame);
		const n = against(frame);
		total += n;
		say(`after a lost context: ${n} differing pixels`);
		if (renderer.lost) {
			say('after a lost context: the renderer did not come back');
			failed = true;
		}
	}
	for (const p of problems) say(p);
	renderer.dispose();
	return failed ? null : total;
}

export async function runCheck(root: HTMLElement): Promise<void> {
	const out = document.createElement('pre');
	root.append(out);
	const say = (line: string) => {
		out.textContent = `${out.textContent ?? ''}${line}\n`;
	};
	let result = BROKEN;
	try {
		result = await compare(say);
	} catch (e) {
		say(`the check stopped: ${e instanceof Error ? e.message : String(e)}`);
		result = BROKEN;
	}
	say(`total: ${result}`);
	root.dataset.overflow = String(result);
	root.dataset.ready = '1';
}
