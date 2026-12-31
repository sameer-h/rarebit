import { useEffect, useRef, useState } from 'react';
import { SceneCanvas, type SceneHandle } from '../../scene/SceneCanvas.tsx';
import { scene, strings } from '../../theme.ts';
import { PlayPanel } from '../../ui/game/PlayPanel.tsx';
import { sideways } from '../../ui/game/report.ts';
import { useBand } from '../../ui/game/useBand.ts';
import { useWide } from '../../ui/game/useWide.ts';
import { Button } from '../../ui/kit/Button.tsx';
import { CrtOverlay } from '../../ui/kit/CrtOverlay.tsx';
import { Panel } from '../../ui/kit/Panel.tsx';
import { SpriteSheet } from '../../ui/kit/Sprite.tsx';
import { pageFlags } from '../../ui/pictures.ts';
import { pageTitle } from '../../ui/text.ts';
import {
	SAMPLE_STATES,
	SAMPLES,
	type SampleState,
	sampleStateOf,
} from './samples.ts';

const RESTORED = [3, 0, 2] as const;
const REVEALS: readonly SampleState[] = ['reveal', 'reveal-last'];
const CHECKED: readonly SampleState[] = ['reading', 'typing', 'notes'];
const PHONE_WIDTH = 700;
const TOO_LOW = 4500;

const ignore = () => {};

const timerTurn = () =>
	new Promise<void>((resolve) => {
		setTimeout(resolve, 0);
	});

export function Layout() {
	const [flags] = useState(() =>
		pageFlags(window.location.search, window.location.hostname),
	);
	const [state, setState] = useState(() => sampleStateOf(flags.state));
	const [draft, setDraft] = useState(SAMPLES[state].draft);
	const [settled, setSettled] = useState<SampleState | null>(null);
	const [foldedFor, setFoldedFor] = useState<SampleState | null>(null);
	const [drawing, setDrawing] = useState<boolean | null>(null);
	const wide = useWide();
	const handle = useRef<SceneHandle>(null);
	const panel = useRef<HTMLDivElement>(null);
	const shown = useRef(state);
	shown.current = state;
	const band = useBand(
		panel,
		scene.place.meta.poles.top,
		wide ? 0 : flags.keyboard,
	);
	const reveal = REVEALS.includes(state);
	const folded = foldedFor === state;

	const choose = (next: SampleState) => {
		setState(next);
		setDraft(SAMPLES[next].draft);
		setSettled(null);
		setFoldedFor(null);
	};

	useEffect(() => {
		handle.current?.home();
		handle.current?.begin('standard');
		if (REVEALS.includes(state)) handle.current?.restore('standard', RESTORED);
		let id = requestAnimationFrame(() => {
			id = requestAnimationFrame(() => setSettled(state));
		});
		return () => cancelAnimationFrame(id);
	}, [state]);

	useEffect(() => {
		if (settled === state && reveal && !folded && !band.show)
			setFoldedFor(state);
	}, [settled, state, reveal, folded, band.show]);

	useEffect(() => {
		let on = true;
		document.fonts.ready
			.then(timerTurn)
			.then(timerTurn)
			.then(() => {
				if (!on) return;
				const root = document.documentElement;
				const box =
					panel.current?.querySelector('input')?.getBoundingClientRect()
						.bottom ?? 0;
				const low =
					window.innerWidth < PHONE_WIDTH &&
					CHECKED.includes(shown.current) &&
					box > 0.45 * window.innerHeight;
				root.dataset.overflow = String(sideways() + (low ? TOO_LOW : 0));
				root.dataset.ready = '1';
			});
		return () => {
			on = false;
		};
	}, []);

	const view = { ...SAMPLES[state], draft };

	return (
		<main className="game" id="layout">
			<SpriteSheet />
			<CrtOverlay on={true} />
			<SceneCanvas
				scene={scene}
				ref={handle}
				frames={flags.pictures ? 'timer' : 'screen'}
				onDrawing={setDrawing}
				poleAt={band.poleAt}
				above={band.above}
			/>
			<PlayPanel
				ref={panel}
				view={view}
				folded={folded}
				rabbit={drawing === false}
				onType={setDraft}
				onEnter={ignore}
				onPick={ignore}
				onNext={ignore}
				onSkip={null}
			/>
			<nav
				className={wide ? 'layout-picker layout-picker--wide' : 'layout-picker'}
				aria-label="Sample views"
			>
				<Panel>
					<h1 className="layout-h1">
						{pageTitle(strings.name, 'play layout')}
					</h1>
					<div className="game-row">
						{SAMPLE_STATES.map((s) => (
							<Button key={s} onClick={() => choose(s)}>
								{s}
							</Button>
						))}
					</div>
				</Panel>
			</nav>
		</main>
	);
}
