import { useCallback, useEffect, useRef, useState } from 'react';
import type { Round } from '../../core/types.ts';
import {
	SceneCanvas,
	type SceneHandle,
	windowView,
} from '../../scene/SceneCanvas.tsx';
import { scene, strings } from '../../theme.ts';
import { useWide } from '../../ui/game/useWide.ts';
import { Button } from '../../ui/kit/Button.tsx';
import { CrtOverlay } from '../../ui/kit/CrtOverlay.tsx';
import { LightRow } from '../../ui/kit/LightRow.tsx';
import { Panel } from '../../ui/kit/Panel.tsx';
import { pageFlags } from '../../ui/pictures.ts';
import { pageTitle } from '../../ui/text.ts';
import { keyAction } from './keys.ts';
import { type Timing, timingOf, timingText } from './timing.ts';

const KEPT_FRAMES = 120;
const SHOW_EVERY = 30;
const BITS = [1, 2, 3, 4, 5, 6, 7, 8] as const;
const RESTORED = [3, 0, 6] as const;

function prefersReduced(): boolean {
	return (
		typeof window.matchMedia === 'function' &&
		window.matchMedia('(prefers-reduced-motion: reduce)').matches
	);
}

export function World() {
	const handle = useRef<SceneHandle>(null);
	const [round, setRound] = useState<Round>('standard');
	const [lit, setLit] = useState(0);
	const [drawing, setDrawing] = useState(false);
	const [reduced, setReduced] = useState(prefersReduced);
	const [view, setView] = useState(windowView);
	const wide = useWide();
	const [flags] = useState(() => pageFlags(window.location.search));
	const [timing, setTiming] = useState<Timing | null>(null);
	const [panelHidden, setPanelHidden] = useState(false);
	const roundRef = useRef<Round>('standard');
	const section = useRef<HTMLElement>(null);
	const works = useRef<number[]>([]);
	const gaps = useRef<number[]>([]);
	const sinceShown = useRef(0);

	const onFrame = useCallback((work: number, gap: number) => {
		works.current.push(work);
		if (works.current.length > KEPT_FRAMES) works.current.shift();
		if (gap > 0) {
			gaps.current.push(gap);
			if (gaps.current.length > KEPT_FRAMES) gaps.current.shift();
		}
		sinceShown.current += 1;
		if (sinceShown.current < SHOW_EVERY) return;
		sinceShown.current = 0;
		setTiming(timingOf(works.current, gaps.current));
	}, []);

	const home = useCallback(() => {
		handle.current?.home();
		setLit(0);
	}, []);
	const begin = useCallback((r: Round) => {
		setRound(r);
		roundRef.current = r;
		handle.current?.home();
		handle.current?.begin(r);
		setLit(0);
	}, []);
	const answer = useCallback((bits: number) => {
		handle.current?.begin(roundRef.current);
		handle.current?.answer(bits);
		setLit(0);
	}, []);
	const skip = useCallback(() => {
		const landed = handle.current?.finish() ?? 0;
		setLit((n) => n + landed);
	}, []);
	const restore = useCallback(() => {
		handle.current?.restore(round, RESTORED);
		setLit(0);
	}, [round]);

	useEffect(() => {
		if (panelHidden) section.current?.querySelector('button')?.focus();
	}, [panelHidden]);

	useEffect(() => {
		const onResize = () => setView(windowView());
		window.addEventListener('resize', onResize);
		return () => window.removeEventListener('resize', onResize);
	}, []);

	useEffect(() => {
		const onDown = (e: KeyboardEvent) => {
			const action = keyAction(e);
			if (action?.type === 'answer') answer(action.bits);
			else if (action?.type === 'skip') skip();
			else if (action?.type === 'panel') setPanelHidden((h) => !h);
		};
		window.addEventListener('keydown', onDown);
		return () => window.removeEventListener('keydown', onDown);
	}, [answer, skip]);

	return (
		<main className={wide ? 'gal world world--wide' : 'gal world'}>
			<CrtOverlay on={true} />
			<SceneCanvas
				scene={scene}
				ref={handle}
				frames={flags.pictures ? 'timer' : 'screen'}
				reduced={reduced}
				onLand={setLit}
				onDrawing={setDrawing}
				onFrame={onFrame}
				{...(wide ? {} : { poleAt: 0.8, above: 150 })}
			/>
			<section id="world" aria-label="World" ref={section}>
				{panelHidden ? (
					<Panel>
						<h1 className="gal-h1">{pageTitle(strings.name, 'world')}</h1>
						<Button onClick={() => setPanelHidden(false)}>Show panel</Button>
					</Panel>
				) : (
					<Panel>
						<h1 className="gal-h1">{pageTitle(strings.name, 'world')}</h1>
						<div className="world-row">
							<Button onClick={home}>Home</Button>
							<Button onClick={() => begin('standard')}>Standard round</Button>
							<Button onClick={() => begin('hard')}>Hard round</Button>
							<Button onClick={() => setPanelHidden(true)}>Hide panel</Button>
						</div>
						<div className="world-row">
							{BITS.map((b) => (
								<Button key={b} onClick={() => answer(b)}>
									{b}
								</Button>
							))}
							<Button onClick={skip}>Skip</Button>
							<Button onClick={restore}>Restore 3, miss, 6</Button>
						</div>
						<div className="world-row">
							<label className="gal-option">
								<input
									className="gal-check"
									type="checkbox"
									checked={reduced}
									onChange={(e) => setReduced(e.target.checked)}
								/>
								Reduced motion
							</label>
						</div>
						<div className="world-row">
							<LightRow lit={lit} />
						</div>
						<div className="world-readout">
							<p className="world-readout__line">
								{drawing
									? 'The scene is drawing.'
									: 'The scene is not drawing: plain background.'}
							</p>
							<p className="world-readout__line">
								View {view.vw} by {view.vh} scene pixels, k {view.k}.
							</p>
							{timing ? (
								timingText(timing).map((line) => (
									<p key={line} className="world-readout__line">
										{line}
									</p>
								))
							) : (
								<p className="world-readout__line">
									Frame time: waiting for frames.
								</p>
							)}
							<p className="world-readout__line">
								Keys 1 to 8 answer, S skips, H hides or shows this panel.
							</p>
						</div>
						<p className="world-line">
							<a href="?check=1">Check the renderer against the reference</a>
						</p>
					</Panel>
				)}
			</section>
		</main>
	);
}
