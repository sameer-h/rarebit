import { glyphOf, MAX_BITS, totalBits } from './score.ts';

export function shareText(input: {
	name: string;
	number: number;
	round: string;
	bits: readonly number[];
	relaxed: string | null;
}): string {
	const { name, number, round, bits, relaxed } = input;
	const parts = [
		`${name} #${number}`,
		round,
		`${totalBits(bits)}/${MAX_BITS * bits.length}`,
	];
	if (relaxed !== null) parts.push(relaxed);
	return `${parts.join(' · ')}\n${bits.map(glyphOf).join('')}`;
}
