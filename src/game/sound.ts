import type { Effect } from '../core/round.ts';
import type { Settings } from '../core/save.ts';
import type { Round } from '../core/types.ts';

export const BPM: Record<Round, number> = { standard: 108, hard: 120 };

export type SoundAct =
	| { act: 'music'; bpm: number }
	| { act: 'tempo'; bpm: number }
	| { act: 'reward'; notes: number; every: 2 | 3 }
	| { act: 'quiet' };

export type SoundCue =
	| { type: 'started' | 'resumed'; round: Round }
	| { type: 'effect'; round: Round; effect: Effect }
	| { type: 'left' };

export function firstPress(
	sound: Settings['sound'],
	ready: boolean,
): { unlock: boolean; resume: boolean; disarm: boolean } {
	if (sound !== 'on') return { unlock: false, resume: false, disarm: true };
	if (ready) return { unlock: false, resume: true, disarm: true };
	return { unlock: true, resume: true, disarm: false };
}

export function soundFor(
	cue: SoundCue,
	settings: Pick<Settings, 'sound' | 'music' | 'effects'>,
): SoundAct | null {
	if (cue.type === 'left') return { act: 'quiet' };
	if (settings.sound !== 'on') return null;
	if (cue.type !== 'effect')
		return { act: settings.music > 0 ? 'music' : 'tempo', bpm: BPM[cue.round] };
	const effect = cue.effect;
	if (
		effect.type === 'locked' &&
		effect.result.kind === 'answer' &&
		settings.effects > 0
	)
		return {
			act: 'reward',
			notes: effect.result.bits,
			every: effect.result.bits <= 5 ? 3 : 2,
		};
	return null;
}

export function levelStep(level: number): number {
	if (Number.isNaN(level)) return 4;
	return Math.min(4, Math.max(0, Math.round(level * 4)));
}

export function stepLevel(level: number, by: -1 | 1): number {
	return Math.min(4, Math.max(0, levelStep(level) + by)) / 4;
}

export function cueAfterChange(
	round: Round | null,
	sound: Settings['sound'],
): SoundCue | null {
	if (round === null) return null;
	return sound === 'on' ? { type: 'resumed', round } : { type: 'left' };
}
