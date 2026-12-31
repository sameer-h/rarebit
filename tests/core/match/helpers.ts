export function randomWords(count: number): string[] {
	let seed = 12_345;
	const next = () => {
		seed = (Math.imul(seed, 1_664_525) + 1_013_904_223) >>> 0;
		return seed / 4_294_967_296;
	};
	const words = new Set<string>();
	while (words.size < count) {
		let w = '';
		const length = 3 + Math.floor(next() * 9);
		for (let i = 0; i < length; i++)
			w += String.fromCharCode(97 + Math.floor(next() * 26));
		words.add(w);
	}
	return [...words];
}
