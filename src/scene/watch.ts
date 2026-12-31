export interface Watch {
	frame(gapMs: number): boolean;
}

const WARM_UP = 120;
const KEPT = 180;
const LONGEST_GAP = 250;
const SLOWEST_MEAN = 50;

export function createWatch(): Watch {
	let seen = 0;
	let given = false;
	const kept: number[] = [];
	let sum = 0;
	return {
		frame(gapMs) {
			if (given) return true;
			if (!Number.isFinite(gapMs) || gapMs <= 0) return false;
			seen++;
			if (seen <= WARM_UP) return false;
			const gap = Math.min(gapMs, LONGEST_GAP);
			kept.push(gap);
			sum += gap;
			if (kept.length > KEPT) sum -= kept.shift() ?? 0;
			if (kept.length === KEPT && sum / KEPT > SLOWEST_MEAN) given = true;
			return given;
		},
	};
}
