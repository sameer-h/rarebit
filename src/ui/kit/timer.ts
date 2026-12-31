const LAST_SECONDS = 5;

export interface TimerSegment {
	on: boolean;
	last: boolean;
}

export function timerSegments(
	seconds: number,
	total: number,
): { left: number; segments: TimerSegment[] } {
	const left = Math.max(0, Math.min(total, Math.ceil(seconds)));
	return {
		left,
		segments: Array.from({ length: total }, (_, i) => ({
			on: i < left,
			last: i < LAST_SECONDS,
		})),
	};
}
