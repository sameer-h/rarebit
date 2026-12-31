import type { Round } from '../core/types.ts';

export function hash32(text: string): number {
	let h = 0x811c9dc5;
	for (let i = 0; i < text.length; i++) {
		h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
	}
	return h >>> 0;
}

export type FileKind = 'play' | 'reveal';

export function seedOf(day: string, round: Round, kind: FileKind): number {
	return hash32(`${day}/${round}.${kind}`);
}

export function scramble(bytes: Uint8Array, seed: number): Uint8Array {
	let x = seed >>> 0 || 0x9e3779b9;
	const out = new Uint8Array(bytes.length);
	for (let i = 0; i < bytes.length; i++) {
		x ^= x << 13;
		x >>>= 0;
		x ^= x >>> 17;
		x ^= x << 5;
		x >>>= 0;
		out[i] = (bytes[i] ?? 0) ^ (x & 0xff);
	}
	return out;
}
