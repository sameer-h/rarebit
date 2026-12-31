import { type ReactNode, useEffect, useId, useRef } from 'react';
import { levelStep, stepLevel } from '../../game/sound.ts';
import { strings } from '../../theme.ts';
import { Panel } from '../kit/Panel.tsx';
import { getAudio, unlockSound } from './audio.ts';
import { useSettings } from './useSettings.ts';
import './game.css';

function Level(props: {
	name: string;
	level: number;
	onChange(level: number): void;
}): ReactNode {
	const step = levelStep(props.level);
	return (
		<fieldset className="game-setting">
			<legend className="game-setting__head">
				<span>{props.name}</span>
				<output aria-live="polite">{strings.settings.level(step)}</output>
			</legend>
			<div className="game-level">
				<button
					type="button"
					className="px-btn game-step"
					aria-label={strings.settings.quieter(props.name)}
					aria-disabled={step === 0}
					onClick={() => props.onChange(stepLevel(props.level, -1))}
				>
					{strings.settings.minus}
				</button>
				<span className="px-lights" aria-hidden="true">
					{Array.from({ length: 4 }, (_, i) => (
						<span
							// biome-ignore lint/suspicious/noArrayIndexKey: fixed list of four cells
							key={i}
							className={i < step ? `px-light px-light--${i + 5}` : 'px-light'}
						/>
					))}
				</span>
				<button
					type="button"
					className="px-btn game-step"
					aria-label={strings.settings.louder(props.name)}
					aria-disabled={step === 4}
					onClick={() => props.onChange(stepLevel(props.level, 1))}
				>
					{strings.settings.plus}
				</button>
			</div>
		</fieldset>
	);
}

export function Settings(props: { open: boolean; onClose(): void }) {
	const dialog = useRef<HTMLDialogElement>(null);
	const back = useRef<Element | null>(null);
	const title = useId();
	const [settings, setSettings] = useSettings();

	useEffect(() => {
		const el = dialog.current;
		if (el === null) return;
		if (props.open && !el.open) {
			back.current = document.activeElement;
			el.showModal();
		} else if (!props.open && el.open) el.close();
	}, [props.open]);

	const closed = () => {
		const to = back.current;
		back.current = null;
		props.onClose();
		if (to instanceof HTMLElement && to.isConnected) to.focus();
	};

	const levels = (music: number, effects: number) => {
		setSettings({ music, effects });
		getAudio().levels(music, effects);
	};

	const sound = (next: 'on' | 'muted') => {
		setSettings({ sound: next });
		if (next === 'on') unlockSound({ ...settings, sound: 'on' });
	};

	return (
		<dialog
			ref={dialog}
			className="game-dialog"
			aria-labelledby={title}
			onClose={closed}
		>
			<Panel>
				<h2 id={title} className="game-h2">
					{strings.settings.open}
				</h2>
				<fieldset className="game-setting">
					<legend className="game-setting__head">
						{strings.settings.sound}
					</legend>
					<div className="game-pair">
						<button
							type="button"
							className="px-btn"
							aria-pressed={settings.sound === 'on'}
							onClick={() => sound('on')}
						>
							{strings.settings.on}
						</button>
						<button
							type="button"
							className="px-btn"
							aria-pressed={settings.sound === 'muted'}
							onClick={() => sound('muted')}
						>
							{strings.settings.muted}
						</button>
					</div>
				</fieldset>
				<Level
					name={strings.settings.music}
					level={settings.music}
					onChange={(music) => levels(music, settings.effects)}
				/>
				<Level
					name={strings.settings.effects}
					level={settings.effects}
					onChange={(effects) => levels(settings.music, effects)}
				/>
				<div className="game-setting">
					<label className="game-option">
						<input
							className="game-check"
							type="checkbox"
							checked={settings.crt}
							onChange={(e) => setSettings({ crt: e.target.checked })}
						/>
						{strings.settings.scanlines}
					</label>
					<label className="game-option">
						<input
							className="game-check"
							type="checkbox"
							checked={settings.fastReveals}
							onChange={(e) => setSettings({ fastReveals: e.target.checked })}
						/>
						{strings.settings.fast}
					</label>
				</div>
				<div className="game-row">
					<button
						type="button"
						className="px-btn"
						onClick={() => dialog.current?.close()}
					>
						{strings.settings.close}
					</button>
				</div>
			</Panel>
		</dialog>
	);
}
