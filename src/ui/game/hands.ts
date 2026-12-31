import type { Hands } from '../../game/script.ts';

export const hands: Partial<Hands> = {};

function need<T>(hand: T | undefined, name: string): T {
	if (hand === undefined) throw new Error(`no hand for ${name}`);
	return hand;
}

export function currentHands(): Hands {
	return {
		choose: (step) => need(hands.choose, step.do)(step),
		start: (step) => need(hands.start, step.do)(step),
		type: (step) => need(hands.type, step.do)(step),
		enter: (step) => need(hands.enter, step.do)(step),
		pick: (step) => need(hands.pick, step.do)(step),
		skip: (step) => need(hands.skip, step.do)(step),
		key: (step) => need(hands.key, step.do)(step),
		next: (step) => need(hands.next, step.do)(step),
	};
}
