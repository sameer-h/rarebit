import { EDGE4, FLAT, FULL } from '../depth.ts';
import { NONE } from '../layer.ts';
import { BAYER } from '../math.ts';

export const VERTEX = `#version 300 es
void main() {
	vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
	gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}
`;

const LAYERS = [
	['uFront', 0],
	null,
	['uLights', 1],
	['uLine', 2],
	['uNear', 3],
	['uMid', 4],
	['uFar', 5],
	['uClouds', 6],
	['uSky', 7],
] as const;

function tryLayer(entry: (typeof LAYERS)[number]): string {
	if (!entry)
		return `	if (!hit) {
		k = int(texelFetch(uOverlay, q, 0).r);
		if (k != NONE) { v = k; hit = true; }
	}`;
	const [name, slot] = entry;
	return `	if (!hit) {
		p = q + uOff[${slot}];
		k = layerAt(${name}, p);
		if (k != NONE) { v = k; c = p; hit = true; }
	}`;
}

export function fragmentSource(): string {
	return `#version 300 es
precision highp float;
precision highp int;
precision highp usampler2D;
precision highp sampler2D;
uniform usampler2D uFront;
uniform usampler2D uOverlay;
uniform usampler2D uLights;
uniform usampler2D uLine;
uniform usampler2D uNear;
uniform usampler2D uMid;
uniform usampler2D uFar;
uniform usampler2D uClouds;
uniform usampler2D uSky;
uniform usampler2D uPlans;
uniform sampler2D uPalette;
uniform ivec2 uView;
uniform ivec2 uOff[8];
uniform int uOutside;
uniform ivec4 uCircle;
uniform int uFade;
uniform int uFill;
uniform int uFlat;
out vec4 outColor;
const int NONE = ${NONE};
const int FULL = ${FULL};
const int FLAT = ${FLAT};
const int BAYER[16] = int[16](${BAYER.join(', ')});
const int EDGE4[16] = int[16](${EDGE4.join(', ')});
int layerAt(usampler2D t, ivec2 p) {
	ivec2 s = textureSize(t, 0);
	if (p.x < 0 || p.y < 0 || p.x >= s.x || p.y >= s.y) return NONE;
	return int(texelFetch(t, p, 0).r);
}
int cellOf(ivec2 p) {
	return BAYER[(p.y & 3) * 4 + (p.x & 3)];
}
ivec3 rgbOf(int i) {
	return ivec3(texelFetch(uPalette, ivec2(i, 0), 0).rgb * 255.0 + 0.5);
}
void main() {
	ivec2 q = ivec2(int(gl_FragCoord.x), uView.y - 1 - int(gl_FragCoord.y));
	int v = uFill;
	ivec2 c = q;
	ivec2 p = q;
	int k = NONE;
	bool hit = false;
${LAYERS.map(tryLayer).join('\n')}
	int look = uOutside;
	if (uCircle.z > 0) {
		int r = uCircle.z - EDGE4[cellOf(q)];
		int dx = q.x - uCircle.x;
		int dy = q.y - uCircle.y;
		if (r > 0 && 4 * abs(dx) < r && 24 * abs(dy) < 5 * r && 400 * dx * dx + 576 * dy * dy < 25 * r * r) look = uCircle.w;
	}
	int i = v;
	if (look == FLAT) {
		i = uFlat;
	} else if (look != FULL) {
		int level = int(texelFetch(uPlans, ivec2(i, look * 3 + 2), 0).r);
		i = int(texelFetch(uPlans, ivec2(i, look * 3 + (cellOf(c) < level ? 1 : 0)), 0).r);
	}
	ivec3 lit = rgbOf(i);
	ivec3 base = rgbOf(uFlat & 255);
	ivec3 o = (lit * uFade + base * (256 - uFade)) >> 8;
	outColor = vec4(vec3(o) / 255.0, 1.0);
}
`;
}
