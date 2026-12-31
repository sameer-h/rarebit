import { strings } from '../../theme.ts';
import { timerSegments } from './timer.ts';

export function TimerBar({
	seconds,
	total,
}: {
	seconds: number;
	total: number;
}) {
	const { left, segments } = timerSegments(seconds, total);
	return (
		<div
			className="px-timer"
			role="img"
			aria-label={strings.play.timeLeft(left)}
		>
			{segments.map((seg, i) => {
				const cls = ['px-timer__seg'];
				if (seg.on) cls.push('px-timer__seg--on');
				if (seg.last) cls.push('px-timer__seg--last');
				return (
					// biome-ignore lint/suspicious/noArrayIndexKey: fixed list of segments
					<span key={i} className={cls.join(' ')} />
				);
			})}
		</div>
	);
}
