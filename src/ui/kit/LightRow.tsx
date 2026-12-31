import { strings } from '../../theme.ts';

export function LightRow({ lit }: { lit: number }) {
	return (
		<div className="px-lights" role="img" aria-label={strings.lights(lit)}>
			{Array.from({ length: 8 }, (_, i) => (
				<span
					// biome-ignore lint/suspicious/noArrayIndexKey: fixed list of eight cells
					key={i}
					className={i < lit ? `px-light px-light--${i + 1}` : 'px-light'}
				/>
			))}
		</div>
	);
}
