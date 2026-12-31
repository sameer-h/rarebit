/** Peak level in dBFS; -Infinity for silence. */
export function peakDb(x: Float32Array): number {
	let peak = 0;
	for (const v of x) peak = Math.max(peak, Math.abs(v));
	return 20 * Math.log10(peak);
}

/** RMS level in dBFS; -Infinity for silence. */
export function rmsDb(x: Float32Array): number {
	let sum = 0;
	for (const v of x) sum += v * v;
	return 20 * Math.log10(Math.sqrt(sum / x.length));
}

/** Pearson correlation of two equal-length signals. */
export function correlation(a: Float32Array, b: Float32Array): number {
	if (a.length !== b.length) throw new RangeError('lengths differ');
	const n = a.length;
	let ma = 0;
	let mb = 0;
	for (let i = 0; i < n; i++) {
		ma += a[i] ?? 0;
		mb += b[i] ?? 0;
	}
	ma /= n;
	mb /= n;
	let ab = 0;
	let aa = 0;
	let bb = 0;
	for (let i = 0; i < n; i++) {
		const da = (a[i] ?? 0) - ma;
		const db = (b[i] ?? 0) - mb;
		ab += da * db;
		aa += da * da;
		bb += db * db;
	}
	return ab / Math.sqrt(aa * bb);
}
