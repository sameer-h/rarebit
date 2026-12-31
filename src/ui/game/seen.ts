export interface SeenDoc {
	visibilityState: string;
	addEventListener(type: 'visibilitychange', fn: () => void): void;
	removeEventListener(type: 'visibilitychange', fn: () => void): void;
}

export interface SeenWin {
	addEventListener(type: string, fn: () => void): void;
	removeEventListener(type: string, fn: () => void): void;
}

const SIGNALS = ['focus', 'pointerdown', 'keydown'];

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
