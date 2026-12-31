import { useSyncExternalStore } from 'react';
import type { Settings } from '../../core/save.ts';
import { getGame } from './useGame.ts';

let snapshot: Settings | null = null;
const listeners = new Set<() => void>();

function current(): Settings {
	snapshot ??= getGame().save.settings();
	return snapshot;
}

function subscribe(listener: () => void): () => void {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

function change(patch: Partial<Settings>): void {
	const save = getGame().save;
	save.setSettings(patch);
	snapshot = save.settings();
	for (const listener of [...listeners]) listener();
}

export function useSettings(): [Settings, (patch: Partial<Settings>) => void] {
	return [useSyncExternalStore(subscribe, current), change];
}
