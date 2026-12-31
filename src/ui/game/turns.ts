import { inUse, type SeenDoc, type SeenWin } from './seen.ts';

export const WAIT_MS = 500;
export const SETTLED_MS = 5000;

export interface TurnPorts {
	doc: SeenDoc;
	win: SeenWin;
	phone(): boolean;
	holding(): boolean;
	age(): number;
	later(run: () => void, ms: number): void;
	reload(): void;
	home(): void;
}

export function takeTurns(p: TurnPorts): () => void {
	let gone = false;
	const go = (how: () => void) => {
		gone = true;
		how();
	};
	const settle = (returned: boolean, waited: boolean): void => {
		if (gone || p.doc.visibilityState === 'hidden' || p.holding()) return;
		const settled = returned || p.age() > SETTLED_MS;
		if (settled && inUse(p.doc, p.phone)) go(p.reload);
		else if (waited) go(p.home);
		else p.later(() => settle(returned, true), WAIT_MS);
	};
	const back = () => settle(true, false);
	p.doc.addEventListener('visibilitychange', back);
	p.win.addEventListener('focus', back);
	return () => settle(false, false);
}

export interface FreshPorts {
	doc: SeenDoc;
	win: SeenWin;
	opened: Promise<unknown>;
	mark(): string | null;
	reload(): void;
}

export function keepFresh(p: FreshPorts): void {
	let drawn: string | null = null;
	const look = () => {
		if (p.doc.visibilityState === 'hidden' || drawn === null) return;
		const now = p.mark();
		if (now !== null && now !== drawn) p.reload();
	};
	void p.opened.then(
		() => {
			drawn = p.mark();
		},
		() => {},
	);
	p.doc.addEventListener('visibilitychange', look);
	p.win.addEventListener('focus', look);
}
