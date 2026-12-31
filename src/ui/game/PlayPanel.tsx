import {
	type ReactNode,
	type Ref,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from 'react';
import { trimAfter } from '../../game/band.ts';
import type { PromptView } from '../../game/views.ts';
import { strings } from '../../theme.ts';
import { Button } from '../kit/Button.tsx';
import { LightRow } from '../kit/LightRow.tsx';
import { Panel } from '../kit/Panel.tsx';
import { PromptInput } from '../kit/PromptInput.tsx';
import { Sprite } from '../kit/Sprite.tsx';
import { TimerBar } from '../kit/TimerBar.tsx';
import { noBreakHyphens } from '../text.ts';
import { useWide } from './useWide.ts';
import './game.css';

export const INPUT_FONT = { fontSize: 'max(16px, calc(var(--px) * 11))' };

type Trim = 0 | 1 | 2;

function useTrim(
	key: string,
	live: boolean,
	wide: boolean,
	area: { current: HTMLElement | null },
): Trim {
	const [held, setHeld] = useState<{ key: string; step: Trim }>({
		key,
		step: 0,
	});
	const step = held.key === key ? held.step : 0;
	const measure = () => {
		const box = area.current?.querySelector('input')?.getBoundingClientRect();
		if (box === undefined || !live) return;
		setHeld((was) => {
			const now = was.key === key ? was.step : 0;
			const next = trimAfter(now, box.bottom, window.innerHeight, wide);
			return next === now && was.key === key ? was : { key, step: next };
		});
	};
	const latest = useRef(measure);
	latest.current = measure;
	useLayoutEffect(measure);
	useEffect(() => {
		const reset = () => setHeld({ key, step: 0 });
		window.addEventListener('resize', reset);
		let on = true;
		void document.fonts.ready.then(() => {
			if (on) latest.current();
		});
		return () => {
			on = false;
			window.removeEventListener('resize', reset);
		};
	}, [key]);
	return live ? step : 0;
}

export function PlayPanel(props: {
	view: PromptView;
	folded: boolean;
	rabbit: boolean;
	onType(text: string): void;
	onEnter(): void;
	onPick(id: string): void;
	onNext(): void;
	onSkip: (() => void) | null;
	actions?: ReactNode;
	ref?: Ref<HTMLDivElement>;
}): ReactNode {
	const { view, folded, rabbit, onType, onEnter, onPick, onNext, onSkip } =
		props;
	const hard = view.round === 'hard';
	const wide = useWide();
	const area = useRef<HTMLDivElement>(null);
	const trim = useTrim(`${view.index}:${view.text}`, !view.locked, wide, area);
	return (
		<div
			ref={props.ref}
			className="game-panel"
			data-round={view.round}
			data-stage={view.stage}
		>
			<Panel double={hard}>
				<div className="game-top">
					<LightRow lit={view.lights} />
					<span className="game-where" aria-hidden="true">
						{strings.play.where(view.index + 1, view.of)}
					</span>
					{hard ? <span className="game-tag">{strings.hardTag}</span> : null}
				</div>
				<p
					className={folded ? 'game-prompt game-prompt--folded' : 'game-prompt'}
				>
					<span className="game-hidden">
						{strings.play.position(view.index + 1, view.of)}{' '}
					</span>
					{noBreakHyphens(view.text)}
				</p>
				{folded ? null : (
					<>
						{view.help === null || trim >= 2 ? null : (
							<p className="game-help">{noBreakHyphens(view.help)}</p>
						)}
						{trim >= 1 ? null : (
							<p className="game-help">{strings.play.count(view.count)}</p>
						)}
						{view.timer === null ? null : (
							<div className="game-timer">
								<TimerBar
									seconds={view.timer.seconds}
									total={view.timer.total}
								/>
							</div>
						)}
					</>
				)}
				<div className="game-answer" style={INPUT_FONT} ref={area}>
					<PromptInput
						value={view.draft}
						onChange={onType}
						onSubmit={onEnter}
						glyph={strings.promptGlyph[view.round]}
						label={strings.answerLabel}
					/>
				</div>
				{view.choices.length > 0 ? (
					<div className="game-row">
						{view.choices.map((choice) => (
							<Button key={choice.id} onClick={() => onPick(choice.id)}>
								{choice.label}
							</Button>
						))}
					</div>
				) : null}
				<div className="game-live" aria-live="polite">
					{view.notes.map((note) => (
						<p
							key={`${note.kind}:${note.text}`}
							className={`game-note game-note--${note.kind}`}
						>
							{noBreakHyphens(note.text)}
						</p>
					))}
					{view.locked && view.result !== null ? (
						<p className="game-result">{noBreakHyphens(view.result)}</p>
					) : null}
					{view.locked && view.mark !== null ? (
						<p className="game-mark-line">
							{view.mark === 'egg' ? strings.play.egg : strings.play.pick}
						</p>
					) : null}
					{view.locked && view.about !== null ? (
						<p className="game-about">{noBreakHyphens(view.about)}</p>
					) : null}
				</div>
				{view.locked || onSkip !== null ? (
					<div className="game-row">
						{view.locked ? (
							<Button onClick={onNext}>
								{view.last ? strings.play.finish : strings.play.next}
							</Button>
						) : null}
						{onSkip === null ? null : (
							<Button onClick={onSkip}>{strings.play.skip}</Button>
						)}
						{props.actions}
					</div>
				) : null}
				{rabbit ? (
					<div className="game-rabbit">
						<Sprite id="rabbit" frame="idle" />
					</div>
				) : null}
			</Panel>
		</div>
	);
}
