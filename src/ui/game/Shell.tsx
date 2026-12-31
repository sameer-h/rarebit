import { type ReactNode, type Ref, useEffect, useRef, useState } from 'react';
import type { Round, Stage } from '../../core/types.ts';
import { SceneCanvas, type SceneHandle } from '../../scene/SceneCanvas.tsx';
import { scene, strings } from '../../theme.ts';
import { CrtOverlay } from '../kit/CrtOverlay.tsx';
import { Panel } from '../kit/Panel.tsx';
import { SpriteSheet } from '../kit/Sprite.tsx';
import { pageFlags } from '../pictures.ts';
import { unlockSound } from './audio.ts';
import { FirstVisit } from './FirstVisit.tsx';
import { hands } from './hands.ts';
import { sideways, timerTurn } from './report.ts';
import { getGame, useError } from './useGame.ts';
import { useSettings } from './useSettings.ts';

function useReport(wanted: boolean): void {
	useEffect(() => {
		const root = document.documentElement;
		if (!wanted || root.dataset.report !== '1') return;
		let on = true;
		document.fonts.ready
			.then(timerTurn)
			.then(timerTurn)
			.then(() => {
				if (!on) return;
				root.dataset.overflow = String(sideways());
				root.dataset.ready = '1';
			});
		return () => {
			on = false;
		};
	}, [wanted]);
}

export function Shell(props: {
	round: Round | null;
	stage: Stage;
	scene: Ref<SceneHandle>;
	poleAt?: number;
	above?: number;
	onLand?(lit: number): void;
	onDrawing?(on: boolean): void;
	panel?: Ref<HTMLDivElement>;
	scroll?: boolean;
	quiet?: boolean;
	children: ReactNode;
}) {
	const [flags] = useState(() =>
		pageFlags(window.location.search, window.location.hostname),
	);
	const game = getGame();
	const [settings, setSettings] = useSettings();
	const main = useRef<HTMLElement>(null);
	const chose = useRef(false);
	const choose = (next: 'on' | 'muted') => {
		chose.current = true;
		setSettings({ sound: next });
		if (next === 'on') unlockSound({ ...settings, sound: 'on' });
	};
	const asking = !props.quiet && settings.sound === 'unset';
	useEffect(() => {
		if (!chose.current || asking) return;
		chose.current = false;
		main.current?.querySelector('h1')?.focus({ preventScroll: true });
	});
	useEffect(() => {
		if (flags.script === null || !asking) return;
		hands.choose = (step) => choose(step.sound);
		return () => {
			delete hands.choose;
		};
	});
	const body = asking ? (
		<>
			<h1 className="game-hidden" tabIndex={-1}>
				{props.round === null ? strings.name : strings.roundName[props.round]}
			</h1>
			<FirstVisit onChoose={choose} />
		</>
	) : (
		props.children
	);
	const error = useError();
	const notices = [
		...(game.save.mode === 'ok' ? [] : [strings.notice.notSaving]),
		...(error === null ? [] : [strings.notice.wrong(error)]),
	];
	useReport(flags.script === null);
	const noticePanel =
		notices.length > 0 ? (
			<div className="game-panel">
				<Panel>
					{notices.map((text) => (
						<p key={text}>{text}</p>
					))}
				</Panel>
			</div>
		) : null;
	return (
		<main
			ref={main}
			className="game"
			id="game"
			data-round={props.round ?? 'standard'}
			data-stage={props.stage}
		>
			<SpriteSheet />
			<CrtOverlay on={settings.crt} />
			<SceneCanvas
				scene={scene}
				ref={props.scene}
				frames={flags.pictures ? 'timer' : 'screen'}
				poleAt={props.poleAt}
				above={props.above}
				onLand={props.onLand}
				onDrawing={props.onDrawing}
			/>
			{props.round === null && !props.scroll ? (
				<>
					{noticePanel}
					{asking ? <div className="game-panel game-foot">{body}</div> : body}
				</>
			) : (
				<div className={props.scroll ? 'game-scroll' : 'game-flow'}>
					{noticePanel}
					<div className="game-panel" ref={props.panel}>
						{body}
					</div>
				</div>
			)}
		</main>
	);
}
