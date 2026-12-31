import type { PresetSet, VoicePreset } from '../../../src/audio/voices.ts';

/** Fixed envelopes: lead 6 / 90 / 0.6 / 80, arp 2 / 120 / 0 / 30. */
const lead: VoicePreset = {
	wave: 'pulse25',
	lowpassHz: 4200,
	gainDb: -14,
	attackMs: 6,
	decayMs: 90,
	sustain: 0.6,
	releaseMs: 80,
	vibrato: { hz: 5.5, cents: 7, delayMs: 180 },
	echo: true,
};
const arp: VoicePreset = {
	wave: 'pulse50',
	lowpassHz: 3000,
	gainDb: -18,
	attackMs: 2,
	decayMs: 120,
	sustain: 0,
	releaseMs: 30,
	echo: false,
};

export const presets: Record<'chip' | 'soft' | 'glass', PresetSet> = {
	chip: { name: 'chip', lead, arp, drumsDb: 0 },
	soft: {
		name: 'soft',
		lead: { ...lead, wave: 'soft', lowpassHz: 2200, attackMs: 12 },
		arp: { ...arp, lowpassHz: 1800 },
		drumsDb: -3,
	},
	glass: {
		name: 'glass',
		lead: {
			...lead,
			wave: 'pulse12',
			lowpassHz: 5500,
			sustain: 0.25,
			gainDb: -12,
			vibrato: undefined,
		},
		arp: {
			...arp,
			wave: 'pulse25',
			lowpassHz: 3600,
			gainDb: -15,
			echo: true,
		},
		drumsDb: 0,
	},
};

export const startPreset: keyof typeof presets = 'soft';
