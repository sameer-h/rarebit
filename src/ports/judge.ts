import type { Verdict } from '../core/match/judge.ts';

export interface Judge {
	judge(prompt: number, input: string): Verdict | Promise<Verdict>;
}
