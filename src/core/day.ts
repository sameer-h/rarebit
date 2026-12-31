export const DAY_MS = 86_400_000;

export function dayIndex(date: Date): number {
	return Math.floor(
		Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY_MS,
	);
}

export function dayKey(day: number): string {
	return new Date(day * DAY_MS).toISOString().slice(0, 10);
}

export function parseDayKey(key: string): number | null {
	const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
	if (!match) return null;
	const day = Math.floor(
		Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])) / DAY_MS,
	);
	return Number.isFinite(day) && dayKey(day) === key ? day : null;
}

export function dayNumber(day: number, launchDay: number): number {
	return day - launchDay + 1;
}
