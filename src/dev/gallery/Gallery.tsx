import { type CSSProperties, type ReactNode, useState } from 'react';
import type { Round, Stage } from '../../core/types.ts';
import report from '../../generated/palette-report.json';
import { strings } from '../../theme.ts';
import { Button } from '../../ui/kit/Button.tsx';
import { CrtOverlay } from '../../ui/kit/CrtOverlay.tsx';
import { LightRow } from '../../ui/kit/LightRow.tsx';
import { Panel } from '../../ui/kit/Panel.tsx';
import { PromptInput } from '../../ui/kit/PromptInput.tsx';
import { Sprite, SpriteSheet } from '../../ui/kit/Sprite.tsx';
import { TimerBar } from '../../ui/kit/TimerBar.tsx';
import { pxUnit } from '../../ui/px.ts';
import { pageTitle } from '../../ui/text.ts';
import { MockScreen } from './MockScreen.tsx';

const STAGES: Stage[] = [0, 1, 2, 3];
const ROUNDS: Round[] = ['standard', 'hard'];
const SLOTS = [
	'k0',
	'k1',
	'k2',
	'k3',
	'k4',
	'k5',
	'b1',
	'b2',
	'b3',
	'b4',
	'b5',
	'b6',
	'b7',
	'b8',
	'r1',
	'r2',
	'r3',
	'a1',
	'a2',
	'a3',
];
const STAGE_NAME: Record<Stage, string> = {
	0: '2 colours',
	1: '4 colours',
	2: '16 colours',
	3: 'full palette',
};
const WIDTHS = ['320', '390', 'full'] as const;
type Width = (typeof WIDTHS)[number];

// 28 columns: the most the game sets on one line.
const SAMPLE_LINE = 'The five boxing wizards jump';
const DIGITS = '0123456789';

type Pair = { name: string; ratio: number; min: number };
type Entry = { stage: number; round: string; pairs: Pair[] };

const caption = (stage: Stage, round: Round) =>
	`Stage ${stage} (${STAGE_NAME[stage]}), ${round} round`;

function Section({
	id,
	title,
	children,
}: {
	id: string;
	title: string;
	children: ReactNode;
}) {
	return (
		<section className="gal-section" id={id} aria-labelledby={`${id}-title`}>
			<h2 className="gal-h2" id={`${id}-title`}>
				{title}
			</h2>
			{children}
		</section>
	);
}

function PaletteBlock({ stage, round }: { stage: Stage; round: Round }) {
	const entry = (report as Entry[]).find(
		(e) => e.stage === stage && e.round === round,
	);
	return (
		<div className="gal-block" data-stage={stage} data-round={round}>
			<h3 className="gal-h3">{caption(stage, round)}</h3>
			<ul className="gal-swatches">
				{SLOTS.map((slot) => (
					<li key={slot} className="gal-swatch">
						<span
							className="gal-swatch__chip"
							style={{ background: `var(--${slot})` }}
						/>
						<span>{slot}</span>
					</li>
				))}
			</ul>
			<table className="gal-table">
				<thead>
					<tr>
						<th scope="col">Pair</th>
						<th scope="col">Ratio</th>
						<th scope="col">Min</th>
						<th scope="col">Result</th>
					</tr>
				</thead>
				<tbody>
					{entry?.pairs.map((p) => (
						<tr key={p.name}>
							<td>{p.name}</td>
							<td>{p.ratio.toFixed(2)}</td>
							<td>{p.min}</td>
							<td>{p.ratio >= p.min ? 'pass' : 'FAIL'}</td>
						</tr>
					))}
				</tbody>
			</table>
		</div>
	);
}

function Labelled({ label, children }: { label: string; children: ReactNode }) {
	return (
		<div className="gal-item">
			<p className="gal-note">{label}</p>
			{children}
		</div>
	);
}

function Choice<T extends string>({
	legend,
	name,
	options,
	value,
	onChange,
	label,
}: {
	legend: string;
	name: string;
	options: readonly T[];
	value: T;
	onChange: (v: T) => void;
	label: (v: T) => string;
}) {
	return (
		<fieldset className="gal-fieldset">
			<legend className="gal-legend">{legend}</legend>
			{options.map((o) => (
				<label key={o} className="gal-option">
					<input
						className="gal-check"
						type="radio"
						name={name}
						value={o}
						checked={value === o}
						onChange={() => onChange(o)}
					/>
					{label(o)}
				</label>
			))}
		</fieldset>
	);
}

function widthStyle(width: Width): CSSProperties | undefined {
	if (width === 'full') return undefined;
	const w = Number(width);
	// Lay the screen out as a phone of this width would: its own pixel unit.
	const { cssPx, finePx } = pxUnit(
		window.devicePixelRatio || 1,
		w,
		window.innerHeight,
	);
	return {
		'--px': `${cssPx}px`,
		'--fine': `${finePx}px`,
		width: `${w}px`,
	} as CSSProperties;
}

export function Gallery() {
	const [crt, setCrt] = useState(true);
	const [width, setWidth] = useState<Width>('full');
	const [typed, setTyped] = useState({ standard: '', hard: '' });

	return (
		<main className="gal">
			<SpriteSheet />
			<CrtOverlay on={crt} />
			<h1 className="gal-h1">{pageTitle(strings.name, 'gallery')}</h1>
			<p className="gal-text">
				The screen gains colours as the player scores: stage 0 has 2 colours,
				stage 1 has 4, stage 2 has 16 and stage 3 the full palette. The hard
				round is tinted amber, framed with a double rule, and uses a # prompt
				and a HARD tag.
			</p>
			<nav aria-label="Sections">
				<ul className="gal-nav">
					<li>
						<a href="#palette">Palette</a>
					</li>
					<li>
						<a href="#type">Type</a>
					</li>
					<li>
						<a href="#kit">Kit</a>
					</li>
					<li>
						<a href="#mock">Play screens</a>
					</li>
					<li>
						<a href="#sprites">Sprites</a>
					</li>
					<li>
						<a href="#controls">Controls</a>
					</li>
				</ul>
			</nav>

			<Section id="palette" title="Palette">
				<p className="gal-text">
					Every palette slot at each stage and round, then the contrast of each
					pair of tokens against its minimum.
				</p>
				{STAGES.flatMap((s) =>
					ROUNDS.map((r) => (
						<PaletteBlock key={`${s}-${r}`} stage={s} round={r} />
					)),
				)}
			</Section>

			<Section id="type" title="Type">
				{[1, 2, 3].map((n) => (
					<div key={n} className="gal-item">
						<p className="gal-note">{`${n}×`}</p>
						<p className={`gal-type gal-type--${n}`}>{SAMPLE_LINE}</p>
						<p className={`gal-type gal-type--${n}`}>{DIGITS}</p>
					</div>
				))}
				<p className="gal-text">
					At 1× the sample line is 28 columns, the widest line the game sets.
				</p>
			</Section>

			<Section id="kit" title="Kit">
				<div className="gal-row">
					<Panel>
						<p>Single rule</p>
					</Panel>
					<Panel double>
						<p>Double rule</p>
					</Panel>
				</div>
				<div className="gal-row">
					<Labelled label="Button">
						<Button onClick={() => {}}>Submit</Button>
					</Labelled>
					<Labelled label="Pressed">
						<div className="gal-pressed">
							<Button onClick={() => {}}>Submit</Button>
						</div>
					</Labelled>
					<Labelled label="Disabled">
						<Button onClick={() => {}} disabled>
							Submit
						</Button>
					</Labelled>
				</div>
				{ROUNDS.map((r) => (
					<div key={r} className="gal-tint" data-stage={3} data-round={r}>
						<Labelled label={`Input, ${r} round`}>
							<PromptInput
								value={typed[r]}
								onChange={(v) => setTyped({ ...typed, [r]: v })}
								onSubmit={() => {}}
								glyph={strings.promptGlyph[r]}
								label={`${strings.answerLabel}, ${r} round`}
							/>
						</Labelled>
					</div>
				))}
				{[0, 3, 8].map((n) => (
					<Labelled key={n} label={`Lights, ${n} of 8 lit`}>
						<LightRow lit={n} />
					</Labelled>
				))}
				<Labelled label="Timer, 30 of 30 s">
					<TimerBar seconds={30} total={30} />
				</Labelled>
				<Labelled label="Timer, 4 of 30 s">
					<TimerBar seconds={4} total={30} />
				</Labelled>
			</Section>

			<Section id="mock" title="Play screens">
				<p className="gal-text">
					One screen per stage and round. Change the screen width under{' '}
					<a href="#controls">Controls</a>.
				</p>
				<div className="gal-mocks">
					{STAGES.flatMap((s) =>
						ROUNDS.map((r) => (
							<div
								key={`${s}-${r}`}
								id={`mock-${s}-${r}`}
								className={
									width === 'full' ? 'gal-frame gal-frame--full' : 'gal-frame'
								}
								style={widthStyle(width)}
							>
								<h3 className="gal-h3">{caption(s, r)}</h3>
								<MockScreen stage={s} round={r} />
							</div>
						)),
					)}
				</div>
			</Section>

			<Section id="sprites" title="Sprites">
				{([0, 3] as Stage[]).flatMap((s) =>
					ROUNDS.map((r) => (
						<div
							key={`${s}-${r}`}
							className="gal-block"
							data-stage={s}
							data-round={r}
						>
							<h3 className="gal-h3">{caption(s, r)}</h3>
							<div className="gal-row">
								<Labelled label="Rabbit 1×">
									<Sprite id="rabbit" frame="idle" />
								</Labelled>
								<Labelled label="Egg 1×">
									<Sprite id="egg" frame="rest" />
								</Labelled>
							</div>
							<div className="gal-row">
								<div className="gal-item gal-big">
									<p className="gal-note">Rabbit 8×</p>
									<Sprite id="rabbit" frame="idle" scale={8} />
								</div>
								<div className="gal-item gal-big">
									<p className="gal-note">Egg 8×</p>
									<Sprite id="egg" frame="rest" scale={8} />
								</div>
							</div>
						</div>
					)),
				)}
			</Section>

			<Section id="controls" title="Controls">
				<div className="gal-row">
					<fieldset className="gal-fieldset">
						<legend className="gal-legend">Effects</legend>
						<label className="gal-option">
							<input
								className="gal-check"
								type="checkbox"
								checked={crt}
								onChange={(e) => setCrt(e.target.checked)}
							/>
							CRT scanlines
						</label>
					</fieldset>
					<Choice
						legend="Play screen width"
						name="width"
						options={WIDTHS}
						value={width}
						onChange={setWidth}
						label={(w) => (w === 'full' ? 'Full' : `${w} wide`)}
					/>
				</div>
			</Section>
		</main>
	);
}
