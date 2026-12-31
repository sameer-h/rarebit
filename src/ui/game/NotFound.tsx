import { strings } from '../../theme.ts';
import { Panel } from '../kit/Panel.tsx';

export function NotFound() {
	return (
		<main className="game" id="game" data-round="standard" data-stage={3}>
			<div className="game-panel">
				<Panel>
					<h1 className="game-h1">{strings.name}</h1>
					<p>{strings.notFound.text}</p>
					<a className="game-small" href="/">
						{strings.notFound.home}
					</a>
				</Panel>
			</div>
		</main>
	);
}
