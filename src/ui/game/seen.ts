export interface SeenDoc {
	visibilityState: string;
	hasFocus(): boolean;
	addEventListener(type: 'visibilitychange', fn: () => void): void;
	removeEventListener(type: 'visibilitychange', fn: () => void): void;
}

export interface SeenWin {
	addEventListener(type: string, fn: () => void): void;
	removeEventListener(type: string, fn: () => void): void;
}

const SIGNALS = ['focus', 'pointerdown', 'keydown'];
const PHONE = '(pointer: coarse)';

export const onPhone = (): boolean => window.matchMedia(PHONE).matches;

export const inUse = (doc: SeenDoc, phone: () => boolean): boolean =>
	doc.visibilityState !== 'hidden' && (phone() || doc.hasFocus());

export function whenSeen(doc: SeenDoc, win: SeenWin, run: () => void): void {
	if (doc.visibilityState !== 'hidden') {
		run();
		return;
	}
	const onChange = () => {
		if (doc.visibilityState !== 'hidden') go();
	};
	const go = () => {
		doc.removeEventListener('visibilitychange', onChange);
		for (const type of SIGNALS) win.removeEventListener(type, go);
		run();
	};
	doc.addEventListener('visibilitychange', onChange);
	for (const type of SIGNALS) win.addEventListener(type, go);
}
