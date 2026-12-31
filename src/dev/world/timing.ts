export interface Timing {
	count: number;
	work: number;
	worstWork: number;
	gap: number;
	worstGap: number;
}

function meanAndWorst(values: readonly number[]): [number, number] {
	let sum = 0;
	let worst = 0;
	for (const v of values) {
		sum += v;
		worst = Math.max(worst, v);
	}
	return [sum / values.length, worst];
}

export function timingOf(
	work: readonly number[],
	gaps: readonly number[],
): Timing | null {
	if (work.length === 0 || gaps.length === 0) return null;
	const [meanWork, worstWork] = meanAndWorst(work);
	const [meanGap, worstGap] = meanAndWorst(gaps);
	return {
		count: work.length,
		work: meanWork,
		worstWork,
		gap: meanGap,
		worstGap,
	};
}

export function timingText(t: Timing): [string, string] {
	return [
		`Script time over the last ${t.count} frames: mean ${t.work.toFixed(2)} ms, worst ${t.worstWork.toFixed(2)} ms.`,
		`Frames arrive every ${t.gap.toFixed(1)} ms (${Math.round(1000 / t.gap)} a second), worst gap ${t.worstGap.toFixed(1)} ms.`,
	];
}
