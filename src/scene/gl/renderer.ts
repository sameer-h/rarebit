import { FULL } from '../depth.ts';
import type { FrameData } from '../frame.ts';
import { LAYERS, type LayerName, type World } from '../place.ts';
import { fragmentSource, VERTEX } from './shader.ts';

export interface Renderer {
	readonly lost: boolean;
	resize(vw: number, vh: number): void;
	draw(frame: FrameData): void;
	read(out: Uint8Array): void;
	dispose(): void;
}

const UNIFORM: Record<LayerName, string> = {
	front: 'uFront',
	line: 'uLine',
	near: 'uNear',
	mid: 'uMid',
	far: 'uFar',
	clouds: 'uClouds',
	sky: 'uSky',
};

const LIGHTS = LAYERS.length;
const OVERLAY = LIGHTS + 1;
const PLANS = LIGHTS + 2;
const PALETTE = LIGHTS + 3;

interface Gpu {
	program: WebGLProgram;
	vao: WebGLVertexArrayObject;
	textures: WebGLTexture[];
	at: Record<
		'view' | 'off' | 'outside' | 'circle' | 'fade' | 'fill' | 'flat',
		WebGLUniformLocation | null
	>;
}

function compile(
	gl: WebGL2RenderingContext,
	type: number,
	source: string,
	report: (problem: string) => void,
): WebGLShader | null {
	const shader = gl.createShader(type);
	if (!shader) {
		report('no shader could be made');
		return null;
	}
	gl.shaderSource(shader, source);
	gl.compileShader(shader);
	if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
	const kind = type === gl.VERTEX_SHADER ? 'vertex' : 'fragment';
	report(
		`the ${kind} shader did not compile: ${gl.getShaderInfoLog(shader) ?? ''}`,
	);
	gl.deleteShader(shader);
	return null;
}

function link(
	gl: WebGL2RenderingContext,
	report: (problem: string) => void,
): WebGLProgram | null {
	const vs = compile(gl, gl.VERTEX_SHADER, VERTEX, report);
	const fs = compile(gl, gl.FRAGMENT_SHADER, fragmentSource(), report);
	if (!vs || !fs) {
		if (vs) gl.deleteShader(vs);
		if (fs) gl.deleteShader(fs);
		return null;
	}
	const program = gl.createProgram();
	gl.attachShader(program, vs);
	gl.attachShader(program, fs);
	gl.linkProgram(program);
	gl.deleteShader(vs);
	gl.deleteShader(fs);
	if (gl.getProgramParameter(program, gl.LINK_STATUS)) return program;
	report(`the program did not link: ${gl.getProgramInfoLog(program) ?? ''}`);
	gl.deleteProgram(program);
	return null;
}

function texture(
	gl: WebGL2RenderingContext,
	unit: number,
	integer: boolean,
	w: number,
	h: number,
	px: Uint8Array | null,
): WebGLTexture {
	const t = gl.createTexture();
	gl.activeTexture(gl.TEXTURE0 + unit);
	gl.bindTexture(gl.TEXTURE_2D, t);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
	gl.texImage2D(
		gl.TEXTURE_2D,
		0,
		integer ? gl.R8UI : gl.RGBA8,
		w,
		h,
		0,
		integer ? gl.RED_INTEGER : gl.RGBA,
		gl.UNSIGNED_BYTE,
		px,
	);
	return t;
}

const whole = (n: number): number => Math.max(1, Math.floor(n) || 0);

export function createRenderer(
	canvas: HTMLCanvasElement,
	w: World,
	report: (problem: string) => void = () => {},
): Renderer | null {
	const gl = canvas.getContext('webgl2', {
		alpha: false,
		antialias: false,
		depth: false,
		stencil: false,
	});
	if (!gl) return null;
	const widest = Math.max(
		w.lights.w,
		w.lights.h,
		...LAYERS.map((n) => Math.max(w.layers[n].w, w.layers[n].h)),
	);
	if (widest > gl.getParameter(gl.MAX_TEXTURE_SIZE)) return null;
	return start(canvas, gl, w, report);
}

function start(
	canvas: HTMLCanvasElement,
	gl: WebGL2RenderingContext,
	w: World,
	report: (problem: string) => void,
): Renderer | null {
	let vw = whole(canvas.width);
	let vh = whole(canvas.height);
	let scratch = new Uint8Array(vw * vh * 4);
	let lost = false;
	let disposed = false;

	function setup(): Gpu | null {
		const program = link(gl, report);
		return program ? prepare(program) : null;
	}

	function prepare(program: WebGLProgram): Gpu {
		// biome-ignore lint/correctness/useHookAtTopLevel: WebGL's useProgram, not a React hook
		gl.useProgram(program);
		gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
		gl.pixelStorei(gl.PACK_ALIGNMENT, 1);
		const textures: WebGLTexture[] = [];
		LAYERS.forEach((name, unit) => {
			const layer = w.layers[name];
			textures.push(texture(gl, unit, true, layer.w, layer.h, layer.px));
			gl.uniform1i(gl.getUniformLocation(program, UNIFORM[name]), unit);
		});
		const plansH = Math.floor(w.plans.length / 256);
		const units: [string, WebGLTexture][] = [
			[
				'uLights',
				texture(gl, LIGHTS, true, w.lights.w, w.lights.h, w.lights.px),
			],
			['uOverlay', texture(gl, OVERLAY, true, vw, vh, null)],
			[
				'uPlans',
				texture(
					gl,
					PLANS,
					true,
					256,
					plansH,
					w.plans.subarray(0, plansH * 256),
				),
			],
			['uPalette', texture(gl, PALETTE, false, 256, 1, null)],
		];
		units.forEach(([name, t], i) => {
			textures.push(t);
			gl.uniform1i(gl.getUniformLocation(program, name), LIGHTS + i);
		});
		const at = (name: string) => gl.getUniformLocation(program, name);
		return {
			program,
			vao: gl.createVertexArray(),
			textures,
			at: {
				view: at('uView'),
				off: at('uOff'),
				outside: at('uOutside'),
				circle: at('uCircle'),
				fade: at('uFade'),
				fill: at('uFill'),
				flat: at('uFlat'),
			},
		};
	}

	let gpu = setup();
	if (!gpu) return null;

	const onLost = (e: Event) => {
		e.preventDefault();
		lost = true;
		gpu = null;
	};
	const onRestored = () => {
		if (disposed) return;
		gpu = setup();
		lost = gpu === null;
	};
	canvas.addEventListener('webglcontextlost', onLost);
	canvas.addEventListener('webglcontextrestored', onRestored);

	function resize(nw: number, nh: number) {
		vw = whole(nw);
		vh = whole(nh);
		canvas.width = vw;
		canvas.height = vh;
		scratch = new Uint8Array(vw * vh * 4);
		if (!gpu || lost) return;
		gl.activeTexture(gl.TEXTURE0 + OVERLAY);
		gl.texImage2D(
			gl.TEXTURE_2D,
			0,
			gl.R8UI,
			vw,
			vh,
			0,
			gl.RED_INTEGER,
			gl.UNSIGNED_BYTE,
			null,
		);
	}

	function uploadLights(dirty: FrameData['lightsDirty']) {
		if (!dirty) return;
		const x0 = Math.max(0, Math.floor(dirty[0]));
		const x1 = Math.min(w.lights.w, Math.ceil(dirty[1]));
		if (x1 <= x0) return;
		gl.activeTexture(gl.TEXTURE0 + LIGHTS);
		gl.pixelStorei(gl.UNPACK_ROW_LENGTH, w.lights.w);
		gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, x0);
		gl.texSubImage2D(
			gl.TEXTURE_2D,
			0,
			x0,
			0,
			x1 - x0,
			w.lights.h,
			gl.RED_INTEGER,
			gl.UNSIGNED_BYTE,
			w.lights.px,
		);
		gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0);
		gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, 0);
	}

	function draw(frame: FrameData) {
		if (disposed || lost || !gpu || gl.isContextLost()) return;
		if (frame.vw !== vw || frame.vh !== vh) resize(frame.vw, frame.vh);
		paint(gpu, frame);
	}

	function paint(gpu: Gpu, frame: FrameData) {
		// biome-ignore lint/correctness/useHookAtTopLevel: WebGL's useProgram, not a React hook
		gl.useProgram(gpu.program);
		gl.activeTexture(gl.TEXTURE0 + OVERLAY);
		gl.texSubImage2D(
			gl.TEXTURE_2D,
			0,
			0,
			0,
			vw,
			vh,
			gl.RED_INTEGER,
			gl.UNSIGNED_BYTE,
			frame.overlay.subarray(0, vw * vh),
		);
		gl.activeTexture(gl.TEXTURE0 + PALETTE);
		gl.texSubImage2D(
			gl.TEXTURE_2D,
			0,
			0,
			0,
			256,
			1,
			gl.RGBA,
			gl.UNSIGNED_BYTE,
			frame.palette.subarray(0, 1024),
		);
		uploadLights(frame.lightsDirty);
		const c = frame.circle;
		gl.uniform2i(gpu.at.view, vw, vh);
		gl.uniform2iv(gpu.at.off, frame.offsets.subarray(0, 16));
		gl.uniform1i(gpu.at.outside, frame.outside);
		gl.uniform4i(
			gpu.at.circle,
			c ? c.x : 0,
			c ? c.y : 0,
			c ? c.r4 : 0,
			c ? c.inside : FULL,
		);
		gl.uniform1i(gpu.at.fade, frame.fade);
		gl.uniform1i(gpu.at.fill, w.fill);
		gl.uniform1i(gpu.at.flat, w.flat);
		gl.viewport(0, 0, vw, vh);
		gl.bindVertexArray(gpu.vao);
		gl.drawArrays(gl.TRIANGLES, 0, 3);
		gl.bindVertexArray(null);
	}

	function read(out: Uint8Array) {
		if (disposed || lost || !gpu) return;
		gl.readPixels(0, 0, vw, vh, gl.RGBA, gl.UNSIGNED_BYTE, scratch);
		const row = vw * 4;
		for (let y = 0; y < vh && (y + 1) * row <= out.length; y++) {
			const from = (vh - 1 - y) * row;
			out.set(scratch.subarray(from, from + row), y * row);
		}
	}

	function dispose() {
		if (disposed) return;
		disposed = true;
		canvas.removeEventListener('webglcontextlost', onLost);
		canvas.removeEventListener('webglcontextrestored', onRestored);
		if (gpu && !gl.isContextLost()) {
			for (const t of gpu.textures) gl.deleteTexture(t);
			gl.deleteVertexArray(gpu.vao);
			gl.deleteProgram(gpu.program);
		}
		gpu = null;
	}

	return {
		get lost() {
			return lost;
		},
		resize,
		draw,
		read,
		dispose,
	};
}
