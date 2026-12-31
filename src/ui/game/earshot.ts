import { inUse, type SeenDoc, type SeenWin } from './seen.ts';

export const NEAR_S = 0.3;
export const FAR_S = 3;

export interface Sounding {
	onHidden(): void;
	onVisible(): void;
	lookAhead(seconds: number): void;
}

export interface Line {
	postMessage(message: string): void;
	onmessage: ((event: MessageEvent) => void) | null;
}

export function keepHearing(
	doc: SeenDoc,
	win: SeenWin,
	line: Line | null,
	phone: () => boolean,
	engine: () => Sounding | null,
): void {
	const here = () => {
		if (doc.visibilityState === 'hidden') return;
		engine()?.lookAhead(NEAR_S);
		if (line !== null && !inUse(doc, phone)) return;
		line?.postMessage('here');
		engine()?.onVisible();
	};
	const away = () => {
		if (line === null || phone()) engine()?.onHidden();
		else engine()?.lookAhead(FAR_S);
	};
	doc.addEventListener('visibilitychange', () => {
		if (doc.visibilityState === 'hidden') away();
		else here();
	});
	win.addEventListener('focus', here);
	if (line !== null) line.onmessage = () => engine()?.onHidden();
	here();
}
