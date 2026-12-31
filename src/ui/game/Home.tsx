import { useRef, useState } from 'react';
import { dayIndex } from '../../core/day.ts';
import type { Round } from '../../core/types.ts';
import { cardOf } from '../../game/views.ts';
import { gamePages } from '../../pages.ts';
import type { SceneHandle } from '../../scene/SceneCanvas.tsx';
import { strings } from '../../theme.ts';
import { Panel } from '../kit/Panel.tsx';
import { Settings } from './Settings.tsx';
import { Shell } from './Shell.tsx';
import { getGame, useSlot } from './useGame.ts';
import { useWide } from './useWide.ts';

function RoundCard(props: {
	round: Round;
	path: string;
	last: boolean;
	onSettings(): void;
}) {
	const slot = useSlot(props.round);
	const card = cardOf(
		slot,
		getGame().save.history(props.round),
		dayIndex(new Date()),
	);
	const hard = card.round === 'hard';
	return (
		<div className="game-card" data-round={card.round} data-stage={card.stage}>
			<Panel double={hard}>
				<div className="game-card__row">
					<h2 className="game-card__name">
						{strings.roundName[card.round]}
						{hard ? (
							<span className="game-tag" aria-hidden="true">
								{strings.hardTag}
							</span>
						) : null}
					</h2>
					{props.last ? (
						<span className="game-links">
							<button
								type="button"
								className="game-small game-plain"
								onClick={props.onSettings}
							>
								{strings.settings.open}
							</button>
							<a className="game-small" href="/about/">
								{strings.home.about}
							</a>
							{__PUBLIC_BUILD__ ? null : (
								<a className="game-small" href="/review.html">
									{strings.home.review}
								</a>
							)}
						</span>
					) : null}
				</div>
				<p className="game-card__line">{card.line}</p>
				<div className="game-card__row">
					{card.action === null ? null : (
						<a className="px-btn game-link" href={props.path}>
							{card.action}
						</a>
					)}
					{card.streak > 0 ? <p>{strings.home.streak(card.streak)}</p> : null}
				</div>
			</Panel>
		</div>
	);
}

export function Home() {
	const handle = useRef<SceneHandle>(null);
	const [drawing, setDrawing] = useState<boolean | null>(null);
	const wide = useWide();
	const [open, setOpen] = useState(false);
	return (
		<Shell round={null} stage={3} scene={handle} onDrawing={setDrawing}>
			{drawing === false ? (
				<div className="game-panel">
					<Panel>
						<h1 className="game-h1" tabIndex={-1}>
							{strings.name}
						</h1>
					</Panel>
				</div>
			) : (
				<h1 className="game-hidden" tabIndex={-1}>
					{strings.name}
				</h1>
			)}
			<div
				className={
					wide ? 'game-panel game-foot game-foot--wide' : 'game-panel game-foot'
				}
			>
				{gamePages.map((page, i) => (
					<RoundCard
						key={page.round}
						round={page.round}
						path={page.path}
						last={i === gamePages.length - 1}
						onSettings={() => setOpen(true)}
					/>
				))}
			</div>
			<Settings open={open} onClose={() => setOpen(false)} />
		</Shell>
	);
}
