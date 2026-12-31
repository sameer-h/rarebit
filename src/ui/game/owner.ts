import type { Round } from '../../core/types.ts';
import type { KeyValueStore } from '../../ports/store.ts';

export const ownerKey = (round: Round): string => `rb.tab.${round}`;

export function claim(store: KeyValueStore, round: Round, id: string): boolean {
	try {
		store.setItem(ownerKey(round), id);
		return true;
	} catch {
		return false;
	}
}

export function holds(store: KeyValueStore, round: Round, id: string): boolean {
	try {
		const stored: unknown = store.getItem(ownerKey(round));
		return typeof stored !== 'string' || stored === id;
	} catch {
		return true;
	}
}

export function fenced(
	store: KeyValueStore,
	keys: readonly string[],
	holding: () => boolean,
	lost: () => void,
): KeyValueStore {
	const guard = (key: string) => {
		if (!keys.includes(key) || holding()) return;
		lost();
		throw new Error('another page of this round is playing');
	};
	return {
		getItem: (key) => store.getItem(key),
		setItem(key, value) {
			guard(key);
			store.setItem(key, value);
		},
		removeItem(key) {
			guard(key);
			store.removeItem(key);
		},
	};
}
