import type { Voice } from '../../audio/score.ts';

export function feedbackText(s: {
	preset: string;
	bpm: number;
	muted: Voice[];
	notes: string;
}): string {
	const notes = s.notes.trim();
	return [
		'Audition feedback',
		`preset: ${s.preset}`,
		`tempo: ${s.bpm}`,
		`muted: ${s.muted.length > 0 ? s.muted.join(', ') : 'none'}`,
		`notes: ${notes || '(none)'}`,
	].join('\n');
}
