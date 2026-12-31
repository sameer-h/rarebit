export type Put = (x: number, y: number, slot: string) => void;

export interface Actor<P = unknown> {
	seated(): P;
	idle(ms: number): P;
	hop(u: number): { travel: number; lift: number; pose: P };
	settle(v: number): P;
	draw(put: Put, x: number, y: number, pose: P): void;
}
