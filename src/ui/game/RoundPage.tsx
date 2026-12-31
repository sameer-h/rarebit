import {
	type ReactNode,
	useCallback,
	useEffect,
	useMemo,
	useReducer,
	useRef,
	useState,
} from 'react';
import { dayIndex } from '../../core/day.ts';
import { DRAFT_MAX, type RoundState } from '../../core/round.ts';
import type { Settings } from '../../core/save.ts';
import type { Round } from '../../core/types.ts';
import { type Band, foldAfter, heldBand } from '../../game/band.ts';
import {
	keepsFocus,
	resultKey,
	revealButton,
	revealTap,
	type Spot,
} from '../../game/keys.ts';
import {
	bitsOf,
	type LitEvent,
	litAfter,
	openingOf,
	sceneCallOf,
} from '../../game/link.ts';
import {
	checkScript,
	type Hands,
	runScript,
	SCRIPTS,
} from '../../game/script.ts';
import type { Game } from '../../game/session.ts';
import {
	cueAfterChange,
	firstPress,
	type SoundCue,
	soundFor,
} from '../../game/sound.ts';
import { cardOf, promptOf, summaryOf } from '../../game/views.ts';
import type { SceneHandle } from '../../scene/SceneCanvas.tsx';
import { scene, strings } from '../../theme.ts';
import { Button } from '../kit/Button.tsx';
import { Panel } from '../kit/Panel.tsx';
import { pageFlags } from '../pictures.ts';
import { getAudio, unlockSound } from './audio.ts';
import { currentHands, hands } from './hands.ts';
import { PlayPanel } from './PlayPanel.tsx';
import { sideways, timerTurn } from './report.ts';
import { Settings as SettingsDialog } from './Settings.tsx';
import { Shell } from './Shell.tsx';
import { Summary } from './Summary.tsx';
import { useBand } from './useBand.ts';
import { getClock, getGame, useSlot } from './useGame.ts';
import { useSettings } from './useSettings.ts';
import { useWide } from './useWide.ts';

function openScene(
	handle: SceneHandle | null,
	round: Round,
	how: 'begin' | 'restore' | null,
	state: RoundState | null,
): void {
	if (handle === null || state === null) return;
	if (how === 'begin') {
		handle.home();
		handle.begin(round);
	} else if (how === 'restore') handle.restore(round, bitsOf(state));
}

function hear(cue: SoundCue, settings: Settings, afterMs = 0): void {
	const act = soundFor(cue, settings);
	if (act === null) return;
	const audio = getAudio();
	audio.levels(settings.music, settings.effects);
	audio.act(act, afterMs);
}

const PRESSES = ['keydown', 'pointerup', 'touchend', 'click'] as const;

const focusAnswer = (within: HTMLElement | null) => {
	within?.querySelector('input')?.focus();
};

type Reveal = 'finish' | 'next' | null;

function spotOf(target: EventTarget | null): Spot {
	if (!(target instanceof Element)) return 'scene';
	if (target.closest('dialog')) return 'dialog';
	if (target.closest('input, textarea, select')) return 'field';
	if (target.closest('button, a, label, summary')) return 'control';
	if (target.closest('.game-panel')) return 'panel';
	return 'scene';
}

const settle = () => timerTurn().then(timerTurn);

let scripted = false;

async function playScript(name: string, round: Round, game: Game) {
	let overflow = 999999;
	let problems: string[] = [];
	try {
		const script = Object.hasOwn(SCRIPTS, name) ? SCRIPTS[name] : undefined;
		if (script !== undefined && script.round === round) {
			await runScript(script, currentHands(), settle);
			await settle();
			problems = checkScript(script, game.slot(round));
			await document.fonts.ready;
			await settle();
			overflow = sideways() + 9000 * problems.length;
		} else problems = [`no script ${name} for this round`];
	} catch (cause) {
		overflow = 999999;
		problems = [cause instanceof Error ? cause.message : String(cause)];
	}
	const root = document.documentElement;
	if (problems.length > 0) root.dataset.problems = problems.join('; ');
	root.dataset.overflow = String(overflow);
	root.dataset.ready = '1';
}

type PageHand = Exclude<keyof Hands, 'choose'>;

function offer<K extends PageHand>(name: K, hand: Hands[K] | null): void {
	if (hand === null) delete hands[name];
	else hands[name] = hand;
}

export function RoundPage({ round }: { round: Round }) {
	const game = getGame();
	const slot = useSlot(round);
	const [flags] = useState(() =>
		pageFlags(window.location.search, window.location.hostname),
	);
	const wide = useWide();
	const [relaxed, setRelaxed] = useState(false);
	const relaxedBox = useRef(relaxed);
	relaxedBox.current = relaxed;
	const [played, setPlayed] = useState(false);
	const [armed, setArmed] = useState(false);
	const [drawing, setDrawing] = useState<boolean | null>(null);
	const [typing, setTyping] = useState<{ index: number; text: string } | null>(
		null,
	);
	const [, redraw] = useReducer((n: number) => n + 1, 0);
	const [settingsOpen, setSettingsOpen] = useState(false);
	const [settings] = useSettings();
	const heard = useRef(settings);
	const lit = useRef<number | null>(null);
	const opened = useRef(false);
	const starting = useRef(false);
	const handle = useRef<SceneHandle>(null);
	const panel = useRef<HTMLDivElement>(null);
	const view =
		slot.status === 'live'
			? promptOf(slot, getClock().now(), lit.current)
			: null;
	const summary = useMemo(
		() =>
			slot.status === 'done' || slot.status === 'closed'
				? summaryOf(slot)
				: null,
		[slot],
	);
	const measured = useBand(
		panel,
		scene.place.meta.poles.top,
		wide || summary !== null ? 0 : flags.keyboard,
	);
	const given = useRef<Band>(measured);
	const band = heldBand(given.current, measured, summary !== null);
	given.current = band;
	const card = cardOf(slot, game.save.history(round), dayIndex(new Date()));
	const name = strings.roundName[round];
	const hard = round === 'hard';
	const ticking = view !== null && !view.locked;
	const result = view?.locked ? view.index : null;
	const showing = useRef(false);
	showing.current = result !== null;
	const playing = useRef(false);
	playing.current = view !== null;
	const [foldedAt, setFoldedAt] = useState<number | null>(null);
	const foldNext = foldAfter(foldedAt, result, band.show);
	const folded = result !== null && foldedAt === result;
	const focusKey = view === null ? null : `${view.index}:${view.locked}`;
	const live = slot.status === 'live';

	const light = useCallback((event: LitEvent) => {
		lit.current = litAfter(lit.current, event);
		redraw();
	}, []);

	const running = useCallback(() => handle.current?.running() ?? false, []);

	const reveal = useCallback(
		(decision: Reveal): boolean => {
			if (decision === 'finish') {
				handle.current?.finish();
				light({ type: 'finish' });
			} else if (decision === 'next') void game.dismiss(round);
			return decision !== null;
		},
		[game, round, light],
	);

	useEffect(() => {
		const onKey = (e: KeyboardEvent) => {
			if (!showing.current) return;
			const r = resultKey(running(), e, spotOf(e.target));
			if (r.swallow) {
				e.preventDefault();
				e.stopPropagation();
			}
			if (r.act !== null) reveal(r.act);
		};
		const onPointer = (e: PointerEvent) => {
			if (!showing.current || !e.isPrimary) return;
			reveal(revealTap(running(), spotOf(e.target)));
		};
		const onMouse = (e: MouseEvent) => {
			if (keepsFocus(playing.current, spotOf(e.target))) e.preventDefault();
		};
		window.addEventListener('keydown', onKey, true);
		window.addEventListener('pointerdown', onPointer);
		window.addEventListener('mousedown', onMouse);
		return () => {
			window.removeEventListener('keydown', onKey, true);
			window.removeEventListener('pointerdown', onPointer);
			window.removeEventListener('mousedown', onMouse);
		};
	}, [reveal, running]);

	useEffect(() => {
		if (foldNext !== foldedAt) setFoldedAt(foldNext);
	}, [foldNext, foldedAt]);

	useEffect(() => {
		const before = heard.current;
		heard.current = settings;
		if (
			before.sound === settings.sound &&
			before.music === settings.music &&
			before.effects === settings.effects
		)
			return;
		const cue = cueAfterChange(
			game.slot(round).status === 'live' ? round : null,
			settings.sound,
		);
		if (cue !== null) hear(cue, settings);
	}, [settings, game, round]);

	const pressStart = async () => {
		if (starting.current) return;
		starting.current = true;
		opened.current = true;
		unlockSound(game.save.settings());
		try {
			const started = await game.start(round, relaxedBox.current);
			const after = game.slot(round);
			if (after.status === 'live') {
				light({ type: 'opened' });
				openScene(
					handle.current,
					round,
					openingOf(started, after.state),
					after.state,
				);
				hear(
					started ? { type: 'started', round } : { type: 'resumed', round },
					game.save.settings(),
				);
				return;
			}
			opened.current = false;
			if (!started && after.record !== null && !after.record.closed)
				setPlayed(true);
		} finally {
			starting.current = false;
		}
	};

	useEffect(() => {
		if (slot.status !== 'live' || opened.current) return;
		opened.current = true;
		light({ type: 'opened' });
		openScene(handle.current, round, openingOf(false, slot.state), slot.state);
		setArmed(true);
	}, [slot, round, light]);

	useEffect(() => {
		if (!armed || !live) return;
		const off = () => {
			for (const kind of PRESSES) window.removeEventListener(kind, press, true);
		};
		const press = () => {
			const settings = game.save.settings();
			const next = firstPress(settings.sound, getAudio().ready());
			if (next.disarm) {
				off();
				setArmed(false);
			}
			if (next.unlock) unlockSound(settings);
			if (next.resume) hear({ type: 'resumed', round }, settings);
		};
		for (const kind of PRESSES) window.addEventListener(kind, press, true);
		return off;
	}, [armed, live, game, round]);

	useEffect(() => {
		if (live) return;
		setArmed(false);
		hear({ type: 'left' }, game.save.settings());
	}, [live, game]);

	useEffect(() => {
		const leave = () => hear({ type: 'left' }, game.save.settings());
		window.addEventListener('pagehide', leave);
		return () => {
			window.removeEventListener('pagehide', leave);
			leave();
		};
	}, [game]);

	useEffect(
		() =>
			game.listen((from, effect) => {
				if (from !== round) return;
				const settings = game.save.settings();
				const fast = settings.fastReveals;
				const call = sceneCallOf(effect);
				let afterMs = 0;
				if (call?.call === 'answer') {
					const untilLit = handle.current?.answer(call.bits) ?? 0;
					if (fast) handle.current?.finish();
					else afterMs = untilLit;
				}
				hear({ type: 'effect', round, effect }, settings, afterMs);
				if (call === null) return;
				light(
					call.call === 'answer' ? { type: 'locked', fast } : { type: 'shown' },
				);
			}),
		[game, round, light],
	);

	useEffect(() => {
		if (!ticking) return;
		const id = setInterval(() => {
			void game.send(round, { type: 'tick' });
			redraw();
		}, 250);
		const onChange = () => {
			void game.send(
				round,
				document.hidden ? { type: 'hide' } : { type: 'tick' },
			);
		};
		document.addEventListener('visibilitychange', onChange);
		return () => {
			clearInterval(id);
			document.removeEventListener('visibilitychange', onChange);
		};
	}, [ticking, game, round]);

	useEffect(() => {
		if (focusKey !== null) focusAnswer(panel.current);
	}, [focusKey]);

	const controls =
		view === null
			? null
			: {
					onType: (text: string) => {
						if (view.locked) return;
						const cut = Array.from(text).slice(0, DRAFT_MAX).join('');
						setTyping({ index: view.index, text: cut });
						void game.send(round, { type: 'typed', draft: cut });
					},
					onEnter: () => {
						if (!view.locked) void game.send(round, { type: 'submit' });
					},
					onPick: (id: string) => {
						void game.send(round, { type: 'pick', id });
					},
					onNext: () => {
						reveal(revealButton(running()));
					},
					onSkip:
						slot.state?.relaxed && !view.locked
							? () => {
									void game.send(round, { type: 'skip' });
								}
							: null,
				};

	const startHand = (step: { relaxed: boolean }) => {
		setRelaxed(step.relaxed);
		relaxedBox.current = step.relaxed;
		return pressStart();
	};

	const shown = settings.sound !== 'unset';
	const play = shown ? controls : null;
	const choices = view?.choices ?? [];

	useEffect(() => {
		if (flags.script === null) return;
		offer('start', shown && slot.status === 'new' ? startHand : null);
		offer('type', play && ((step) => play.onType(step.text)));
		offer('enter', play && (() => play.onEnter()));
		offer(
			'pick',
			play &&
				((step) => {
					const choice = choices.find((c) => c.label === step.label);
					if (choice === undefined) throw new Error(`no choice ${step.label}`);
					play.onPick(choice.id);
				}),
		);
		offer('skip', play?.onSkip ?? null);
		offer('next', play && (() => play.onNext()));
		offer(
			'key',
			play &&
				((step) => {
					const box = panel.current?.querySelector('input');
					if (!box) throw new Error('no answer box');
					box.dispatchEvent(
						new KeyboardEvent('keydown', {
							key: step.key,
							bubbles: true,
							cancelable: true,
						}),
					);
				}),
		);
		return () => {
			for (const name of [
				'start',
				'type',
				'enter',
				'pick',
				'skip',
				'next',
				'key',
			] as const)
				delete hands[name];
		};
	});

	useEffect(() => {
		if (flags.script === null || slot.status === 'loading' || scripted) return;
		scripted = true;
		void playScript(flags.script, round, game);
	}, [flags.script, slot.status, round, game]);

	const title = (
		<h1 className="game-h1 game-h1--tagged" tabIndex={-1}>
			{name}
			{hard ? (
				<span className="game-tag" aria-hidden="true">
					{strings.hardTag}
				</span>
			) : null}
		</h1>
	);

	const notices = [
		...(slot.status === 'closed' ? [strings.notice.changed] : []),
		...(played && slot.status === 'done' ? [strings.notice.played] : []),
	];

	const openSettings = (
		<Button onClick={() => setSettingsOpen(true)}>
			{strings.settings.open}
		</Button>
	);

	let body: ReactNode;
	if (slot.status === 'loading')
		body = (
			<h1 className="game-hidden" tabIndex={-1}>
				{name}
			</h1>
		);
	else if (slot.status === 'unavailable')
		body = (
			<Panel double={hard}>
				{title}
				<p>{strings.notice.unavailable}</p>
				<a className="game-small" href="/">
					{strings.summary.home}
				</a>
			</Panel>
		);
	else if (slot.status === 'new')
		body = (
			<Panel double={hard}>
				{title}
				<div className="game-row">
					<Button onClick={pressStart}>{strings.play.start}</Button>
					{openSettings}
					<label className="game-option">
						<input
							className="game-check"
							type="checkbox"
							checked={relaxed}
							onChange={(e) => setRelaxed(e.target.checked)}
						/>
						{strings.play.relaxed}
					</label>
				</div>
			</Panel>
		);
	else if (view !== null && controls !== null) {
		const draft =
			!view.locked && typing?.index === view.index ? typing.text : view.draft;
		body = (
			<>
				<h1 className="game-hidden" tabIndex={-1}>
					{name}
				</h1>
				<PlayPanel
					ref={focusAnswer}
					view={{ ...view, draft }}
					folded={folded}
					rabbit={drawing === false}
					onType={controls.onType}
					onEnter={controls.onEnter}
					onPick={controls.onPick}
					onNext={controls.onNext}
					onSkip={controls.onSkip}
					actions={openSettings}
				/>
			</>
		);
	} else if (summary !== null)
		body = (
			<Summary
				view={summary}
				notices={notices}
				onSettings={() => setSettingsOpen(true)}
			/>
		);
	else
		body = (
			<Panel double={hard}>
				{title}
				<p>{card.line}</p>
				{notices.map((text) => (
					<p key={text}>{text}</p>
				))}
			</Panel>
		);

	return (
		<Shell
			round={round}
			stage={summary?.stage ?? view?.stage ?? card.stage}
			scene={handle}
			poleAt={band.poleAt}
			above={band.above}
			onLand={(n) => light({ type: 'land', lit: n })}
			onDrawing={setDrawing}
			panel={panel}
			scroll={summary !== null}
		>
			{body}
			<SettingsDialog
				open={settingsOpen}
				onClose={() => setSettingsOpen(false)}
			/>
		</Shell>
	);
}
