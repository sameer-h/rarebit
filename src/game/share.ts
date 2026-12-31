import { strings } from '../theme.ts';

export type ShareWay = 'share' | 'copy' | 'select';

export function shareWay(can: {
	share: boolean;
	clipboard: boolean;
	secure: boolean;
}): ShareWay {
	if (can.share) return 'share';
	return can.clipboard && can.secure ? 'copy' : 'select';
}

export function afterShare(
	way: ShareWay,
	outcome: 'ok' | 'cancelled' | 'failed',
	can: { clipboard: boolean; secure: boolean },
): { say: string | null; next: ShareWay | null } {
	if (way === 'select') return { say: strings.summary.byHand, next: null };
	if (outcome === 'ok')
		return {
			say: way === 'share' ? strings.summary.shared : strings.summary.copied,
			next: null,
		};
	if (way === 'share' && outcome === 'cancelled')
		return { say: null, next: null };
	if (way === 'share' && can.clipboard && can.secure)
		return { say: null, next: 'copy' };
	return { say: null, next: 'select' };
}
