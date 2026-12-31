import { AudioEngine } from '../../audio/engine.ts';
import type { Settings } from '../../core/save.ts';
import type { SoundAct } from '../../game/sound.ts';
import { groove, presets, startPreset } from '../../theme.ts';
import { keepHearing, type Sounding } from './earshot.ts';

export interface GameAudio {
	unlock(): void;
	act(a: SoundAct | null, afterMs?: number): void;
	levels(music: number, effects: number): void;
	ready(): boolean;
	engine(): Sounding | null;
}

const quietly = (fn: () => void): void => {
	try {
		fn();
	} catch {}
};

function make(): GameAudio {
	let engine: AudioEngine | null = null;
	let level = { music: 1, effects: 1 };
	let waiting: { bpm: number; play: boolean } | null = null;

	const made = (): AudioEngine => {
		if (engine !== null) return engine;
		const next = new AudioEngine(
			() => new AudioContext(),
			groove,
			presets,
			startPreset,
		);
		next.setLevels(level.music, level.effects);
		engine = next;
		return next;
	};

	const music = (e: AudioEngine, bpm: number, play: boolean): void => {
		e.setBpm(bpm);
		if (play) e.play();
	};

	return {
		unlock() {
			quietly(() => {
				const e = made();
				e.unlock()
					.then(() => {
						const next = waiting;
						waiting = null;
						if (next !== null) music(e, next.bpm, next.play);
					})
					.catch(() => {});
			});
		},
		act(a, afterMs = 0) {
			quietly(() => {
				if (a === null) return;
				if (a.act === 'quiet') {
					waiting = null;
					engine?.stop();
					return;
				}
				if (engine === null) return;
				if (a.act === 'reward')
					engine.reward(a.notes, {
						every: a.every,
						afterS: Number.isFinite(afterMs) ? Math.max(0, afterMs) / 1000 : 0,
					});
				else if (engine.unlocked) music(engine, a.bpm, a.act === 'music');
				else waiting = { bpm: a.bpm, play: a.act === 'music' };
			});
		},
		ready() {
			return engine?.unlocked ?? false;
		},
		engine() {
			return engine;
		},
		levels(musicLevel, effectsLevel) {
			level = { music: musicLevel, effects: effectsLevel };
			quietly(() => engine?.setLevels(musicLevel, effectsLevel));
		},
	};
}

let audio: GameAudio | null = null;

export function getAudio(): GameAudio {
	audio ??= make();
	return audio;
}

const PHONE = '(pointer: coarse)';

export function shareSound(): void {
	quietly(() =>
		keepHearing(
			document,
			window,
			typeof BroadcastChannel === 'undefined'
				? null
				: new BroadcastChannel('rb.sound'),
			() => window.matchMedia(PHONE).matches,
			() => audio?.engine() ?? null,
		),
	);
}

export function unlockSound(settings: Settings): void {
	if (settings.sound !== 'on') return;
	const a = getAudio();
	a.levels(settings.music, settings.effects);
	a.unlock();
}
