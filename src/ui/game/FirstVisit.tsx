import { useEffect, useRef } from 'react';
import { strings } from '../../theme.ts';
import { Panel } from '../kit/Panel.tsx';

export function FirstVisit(props: { onChoose(sound: 'on' | 'muted'): void }) {
	const first = useRef<HTMLButtonElement>(null);
	useEffect(() => {
		first.current?.focus();
	}, []);
	return (
		<Panel>
			<h2 className="game-h1">{strings.first.title}</h2>
			<div className="game-pair">
				<button
					ref={first}
					type="button"
					className="px-btn"
					onClick={() => props.onChoose('on')}
				>
					{strings.first.withSound}
				</button>
				<button
					type="button"
					className="px-btn"
					onClick={() => props.onChoose('muted')}
				>
					{strings.first.muted}
				</button>
			</div>
		</Panel>
	);
}
