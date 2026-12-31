import type { DailyPorts } from '../../content/daily.ts';
import type { Clock } from '../../ports/clock.ts';
import type { KeyValueStore } from '../../ports/store.ts';

export function browserClock(): Clock {
	const session = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
	return {
		now: () => ({
			wall: Date.now(),
			mono: performance.now(),
			session,
		}),
	};
}

export function browserStore(): KeyValueStore {
	return {
		getItem: (key) => window.localStorage.getItem(key),
		setItem: (key, value) => {
			window.localStorage.setItem(key, value);
		},
		removeItem: (key) => {
			window.localStorage.removeItem(key);
		},
	};
}

export function browserDaily(): DailyPorts {
	return {
		bytes: async (path) => {
			try {
				const res = await fetch(`/${path}`, { cache: 'no-cache' });
				if (res.status !== 200) return null;
				return new Uint8Array(await res.arrayBuffer());
			} catch {
				return null;
			}
		},
		gunzip: async (bytes) => {
			const stream = new Blob([bytes as BlobPart])
				.stream()
				.pipeThrough(new DecompressionStream('gzip'));
			return new Uint8Array(await new Response(stream).arrayBuffer());
		},
	};
}
