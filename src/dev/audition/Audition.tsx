import { useEffect, useState } from 'react';
import { AudioEngine, BPM_MAX, BPM_MIN } from '../../audio/engine.ts';
import type { Voice } from '../../audio/score.ts';
import { groove, presets, startPreset, strings } from '../../theme.ts';
import { Button } from '../../ui/kit/Button.tsx';
import { LightRow } from '../../ui/kit/LightRow.tsx';
import { Panel } from '../../ui/kit/Panel.tsx';
import { pageTitle } from '../../ui/text.ts';
import { feedbackText } from './feedback.ts';

type PresetName = keyof typeof presets;
type Part = 'lead' | 'arp' | 'bass' | 'drums';

const PRESETS: { key: string; name: PresetName }[] = [
	{ key: 'A', name: 'chip' },
	{ key: 'B', name: 'soft' },
	{ key: 'C', name: 'glass' },
];
const PARTS: { part: Part; voices: Voice[] }[] = [
	{ part: 'lead', voices: ['lead'] },
	{ part: 'arp', voices: ['arp'] },
	{ part: 'bass', voices: ['bass'] },
	{ part: 'drums', voices: ['shaker', 'rim', 'kick'] },
];
const RUNS = [1, 2, 3, 4, 5, 6, 7, 8];
/** The lights stay on this long after the last note starts. */
const LIGHTS_HOLD_S = 1;

const createContext = () => new AudioContext();

export function Audition() {
	const [engine] = useState(
		() => new AudioEngine(createContext, groove, presets, startPreset),
	);
	const [unlocked, setUnlocked] = useState(false);
	const [playing, setPlaying] = useState(false);
	const [preset, setPreset] = useState<PresetName>(startPreset);
	const [bpm, setBpm] = useState(() => engine.bpm);
	const [muted, setMuted] = useState<Part[]>([]);
	const [notes, setNotes] = useState('');
	const [feedback, setFeedback] = useState('');
	const [where, setWhere] = useState('stopped');
	const [run, setRun] = useState<number[]>([]);
	const [lit, setLit] = useState(0);

	useEffect(() => {
		if (!unlocked) return;
		const onChange = () => {
			if (document.hidden) {
				engine.onHidden();
				setRun([]);
			} else engine.onVisible();
		};
		document.addEventListener('visibilitychange', onChange);
		return () => document.removeEventListener('visibilitychange', onChange);
	}, [engine, unlocked]);

	// Position and lights follow the audio clock, read once per frame.
	useEffect(() => {
		if (!unlocked) return;
		let frame = 0;
		const draw = () => {
			const p = engine.position();
			setWhere(p ? `bar ${p.bar} · beat ${p.beat} · ${p.chord}` : 'stopped');
			const now = engine.time;
			const last = run.at(-1);
			setLit(
				last === undefined || now > last + LIGHTS_HOLD_S
					? 0
					: run.filter((t) => t <= now).length,
			);
			frame = requestAnimationFrame(draw);
		};
		frame = requestAnimationFrame(draw);
		return () => cancelAnimationFrame(frame);
	}, [engine, unlocked, run]);

	useEffect(() => () => engine.stop(), [engine]);

	const locked = !unlocked;
	const mutedVoices = PARTS.filter((p) => muted.includes(p.part)).flatMap(
		(p) => p.voices,
	);

	return (
		<main
			className="aud"
			id="audition"
			data-stage={3}
			data-round="standard"
			data-locked={locked ? '' : undefined}
		>
			<h1 className="aud-h1">{pageTitle(strings.name, 'audition')}</h1>
			<Panel title="Sound">
				<div className="aud-row">
					<Button
						disabled={unlocked}
						onClick={() => {
							engine.unlock().then(
								() => setUnlocked(true),
								() => {},
							);
						}}
					>
						{unlocked ? 'Sound on' : 'Tap to enable sound'}
					</Button>
				</div>
				<p className="aud-note">
					No sound on an iPhone? Check the silent switch on its side.
				</p>
			</Panel>

			<div id="aud-groove">
				<Panel title="Groove">
					<div className="aud-row">
						<Button
							disabled={locked || playing}
							onClick={() => {
								engine.play();
								setPlaying(engine.playing);
							}}
						>
							Play
						</Button>
						<Button
							disabled={locked || !playing}
							onClick={() => {
								engine.stop();
								setRun([]);
								setPlaying(engine.playing);
							}}
						>
							Stop
						</Button>
					</div>
					<p className="aud-where">{where}</p>

					<fieldset className="aud-fieldset" disabled={locked}>
						<legend className="aud-legend">Preset</legend>
						<div className="aud-row">
							{PRESETS.map(({ key, name }) => (
								<label className="aud-option" key={name}>
									<input
										className="aud-check"
										type="radio"
										name="preset"
										value={name}
										checked={preset === name}
										onChange={() => {
											engine.setPreset(name);
											setPreset(name);
										}}
									/>
									{`${key} ${name}`}
								</label>
							))}
						</div>
					</fieldset>

					<div className="aud-tempo" id="aud-tempo">
						<label className="aud-legend" htmlFor="aud-bpm">
							{`Tempo ${bpm} bpm`}
						</label>
						<div className="aud-slider">
							<span aria-hidden="true">Slow</span>
							<input
								id="aud-bpm"
								className="aud-range"
								type="range"
								min={BPM_MIN}
								max={BPM_MAX}
								step={1}
								value={bpm}
								disabled={locked}
								onChange={(ev) => {
									const v = Number(ev.target.value);
									engine.setBpm(v);
									setBpm(engine.bpm);
								}}
							/>
							<span aria-hidden="true">Fast</span>
						</div>
					</div>

					<fieldset className="aud-fieldset" disabled={locked}>
						<legend className="aud-legend">Mute</legend>
						<div className="aud-row">
							{PARTS.map(({ part, voices }) => (
								<label className="aud-option" key={part}>
									<input
										className="aud-check"
										type="checkbox"
										checked={muted.includes(part)}
										onChange={(ev) => {
											const on = ev.target.checked;
											for (const v of voices) engine.setMuted(v, on);
											setMuted((m) =>
												on ? [...m, part] : m.filter((x) => x !== part),
											);
										}}
									/>
									{part}
								</label>
							))}
						</div>
					</fieldset>
				</Panel>
			</div>

			<div id="aud-reward">
				<Panel title="Reward runs">
					<div className="aud-lights">
						<LightRow lit={lit} />
					</div>
					<div className="aud-runs">
						{RUNS.map((n) => (
							<Button
								key={n}
								disabled={locked}
								onClick={() => setRun(engine.reward(n))}
							>
								{String(n)}
							</Button>
						))}
					</div>
				</Panel>
			</div>

			<div id="aud-feedback">
				<Panel title="Feedback">
					<label className="aud-legend" htmlFor="aud-notes">
						Notes
					</label>
					<textarea
						id="aud-notes"
						className="aud-text"
						rows={4}
						value={notes}
						disabled={locked}
						onChange={(ev) => setNotes(ev.target.value)}
					/>
					<div className="aud-row">
						<Button
							disabled={locked}
							onClick={() => {
								const text = feedbackText({
									preset,
									bpm,
									muted: mutedVoices,
									notes,
								});
								setFeedback(text);
								navigator.clipboard?.writeText(text).catch(() => {});
							}}
						>
							Copy feedback
						</Button>
					</div>
					<label className="aud-legend" htmlFor="aud-out">
						Feedback to copy
					</label>
					<textarea
						id="aud-out"
						className="aud-text"
						rows={5}
						readOnly
						value={feedback}
						disabled={locked}
					/>
				</Panel>
			</div>
		</main>
	);
}
