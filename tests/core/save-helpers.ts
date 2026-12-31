export function memoryStore(init: Record<string, string> = {}) {
	const data = new Map(Object.entries(init));
	let failing = false;
	return {
		data,
		fail(on: boolean) {
			failing = on;
		},
		getItem: (key: string) => data.get(key) ?? null,
		setItem(key: string, value: string) {
			if (failing) throw new Error('QuotaExceededError');
			data.set(key, value);
		},
		removeItem(key: string) {
			if (failing) throw new Error('QuotaExceededError');
			data.delete(key);
		},
	};
}

export const dump = (store: { data: Map<string, string> }) =>
	Object.fromEntries(store.data);
