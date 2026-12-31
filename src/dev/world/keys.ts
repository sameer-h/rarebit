export type KeyAction =
	{ type: 'answer'; bits: number } | { type: 'skip' } | { type: 'panel' };

const ANSWER_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8'] as const;

export function keyAction(e: {
	key: string;
	altKey: boolean;
	ctrlKey: boolean;
	metaKey: boolean;
	repeat: boolean;
}): KeyAction | null {
	if (e.altKey || e.ctrlKey || e.metaKey || e.repeat) return null;
	if (ANSWER_KEYS.some((k) => k === e.key))
		return { type: 'answer', bits: Number(e.key) };
	if (e.key === 's' || e.key === 'S') return { type: 'skip' };
	if (e.key === 'h' || e.key === 'H') return { type: 'panel' };
	return null;
}
