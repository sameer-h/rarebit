export function osaDistance(a: string, b: string, max: number): number {
	const x = Array.from(a);
	const y = Array.from(b);
	const over = max + 1;
	if (Math.abs(x.length - y.length) > max) return over;
	if (x.length === 0) return y.length;
	if (y.length === 0) return x.length;
	let older: number[] = [];
	let previous = Array.from({ length: y.length + 1 }, (_, j) => j);
	for (let i = 1; i <= x.length; i++) {
		const row: number[] = [i];
		let low = i;
		for (let j = 1; j <= y.length; j++) {
			const cost = x[i - 1] === y[j - 1] ? 0 : 1;
			let value = Math.min(
				(previous[j] ?? over) + 1,
				(row[j - 1] ?? over) + 1,
				(previous[j - 1] ?? over) + cost,
			);
			if (i > 1 && j > 1 && x[i - 1] === y[j - 2] && x[i - 2] === y[j - 1])
				value = Math.min(value, (older[j - 2] ?? over) + 1);
			row.push(value);
			if (value < low) low = value;
		}
		if (low > max) return over;
		older = previous;
		previous = row;
	}
	return Math.min(previous[y.length] ?? over, over);
}

export function allowedEdits(keyLength: number): 0 | 1 | 2 {
	if (keyLength <= 4) return 0;
	if (keyLength <= 8) return 1;
	return 2;
}

export function digitRuns(key: string): string {
	return (key.match(/\p{N}+/gu) ?? []).join(',');
}
