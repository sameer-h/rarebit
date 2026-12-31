const PASSIVE = new Set(['Tab', 'Shift', 'Control', 'Alt', 'Meta', 'CapsLock']);

const FUNCTION_KEY = /^F([1-9]|1\d|2[0-4])$/;

export function revealKey(
	running: boolean,
	e: { key: string; altKey: boolean; ctrlKey: boolean; metaKey: boolean },
): 'finish' | 'next' | null {
	if (e.altKey || e.ctrlKey || e.metaKey || FUNCTION_KEY.test(e.key))
		return null;
	if (running) return PASSIVE.has(e.key) ? null : 'finish';
	return e.key === 'Enter' || e.key === ' ' ? 'next' : null;
}

const ENTER = { key: 'Enter', altKey: false, ctrlKey: false, metaKey: false };

export function revealButton(running: boolean): 'finish' | 'next' | null {
	return revealKey(running, ENTER);
}

export type Spot = 'field' | 'dialog' | 'control' | 'panel' | 'scene';

export function keepsFocus(playing: boolean, spot: Spot): boolean {
	return playing && spot !== 'field' && spot !== 'dialog';
}

export function revealTap(running: boolean, spot: Spot): 'finish' | null {
	return running && spot === 'scene' ? 'finish' : null;
}

export function resultKey(
	running: boolean,
	e: {
		key: string;
		altKey: boolean;
		ctrlKey: boolean;
		metaKey: boolean;
		repeat: boolean;
	},
	spot: Spot,
): { act: 'finish' | 'next' | null; swallow: boolean } {
	if (spot === 'dialog') return { act: null, swallow: false };
	if (spot === 'control' && (e.key === 'Enter' || e.key === ' '))
		return { act: null, swallow: e.repeat };
	const act = revealKey(running, e);
	if (act === null) return { act: null, swallow: false };
	return { act: e.repeat ? null : act, swallow: true };
}
