import { type ReactNode, useEffect, useState } from 'react';
import {
	checkedLine,
	countLine,
	cutForms,
	cutGroups,
	cutNotes,
	cutScope,
	flagsLine,
	isCut,
	levelLine,
	noteSections,
	simLine,
} from '../../content/cardlines.ts';
import { strings } from '../../theme.ts';
import { sideways } from '../../ui/game/report.ts';
import { Button } from '../../ui/kit/Button.tsx';
import { Panel } from '../../ui/kit/Panel.tsx';
import { pageTitle } from '../../ui/text.ts';
import { type Card, isReply, type Reply } from './reply.ts';

type Load =
	{ state: 'loading' } | { state: 'failed' } | { state: 'ready'; reply: Reply };

function Block({ title, children }: { title: string; children: ReactNode }) {
	return (
		<div className="cards-block">
			<h4 className="cards-h4">{title}</h4>
			{children}
		</div>
	);
}

function Problems({ lines }: { lines: string[] }) {
	if (lines.length === 0) return null;
	return (
		<ul className="cards-list cards-problems">
			{lines.map((line, i) => (
				// biome-ignore lint/suspicious/noArrayIndexKey: lines can repeat and never reorder
				<li key={i}>{line}</li>
			))}
		</ul>
	);
}

function CardView({ card }: { card: Card }) {
	const [whole, setWhole] = useState(false);
	const cut = isCut(card);
	return (
		<article id={card.id}>
			<Panel>
				<h3 className="cards-h3">{card.text}</h3>
				<p className="cards-line">
					{card.id} · {card.status} · {card.track}
				</p>
				<p className="cards-line">
					Scope: {whole ? card.scope : cutScope(card.scope)}
				</p>
				{flagsLine(card.flags) === null ? null : (
					<p className="cards-line">{flagsLine(card.flags)}</p>
				)}
				{card.help === null ? null : (
					<p className="cards-line">Help: {card.help}</p>
				)}
				<p className="cards-line">{countLine(card.count, card.noLink)}</p>
				{card.levels.length === 0 ? (
					<p className="cards-line">No current levels.</p>
				) : (
					<Block title="Levels">
						<ul className="cards-list">
							{card.levels.map((l) => (
								<li key={l.level}>{levelLine(l)}</li>
							))}
						</ul>
					</Block>
				)}
				{card.top.length === 0 ? null : (
					<Block title="Most given">
						<ol className="cards-list">
							{card.top.map((a) => (
								<li key={a.label}>
									{a.label} (level {a.level})
								</li>
							))}
						</ol>
					</Block>
				)}
				{card.picks.length === 0 ? null : (
					<Block title="Popular picks">
						<p className="cards-line">{card.picks.join(', ')}</p>
					</Block>
				)}
				{card.eggs.length === 0 ? null : (
					<Block title="Easter eggs">
						<ul className="cards-list">
							{card.eggs.map((e) => (
								<li key={e.label}>
									{e.label}
									{e.about === null ? '' : `: ${e.about}`}
								</li>
							))}
						</ul>
					</Block>
				)}
				{card.invalid.length === 0 ? null : (
					<Block title="Known wrong answers">
						<ul className="cards-list">
							{(whole ? card.invalid : cutGroups(card.invalid).shown).map(
								(w) => (
									<li key={w.forms.join('|')}>
										{whole ? w.forms.join(', ') : cutForms(w.forms)}: {w.reason}
										{w.duringPlay ? '' : ' (not shown to players)'}
									</li>
								),
							)}
							{whole || cutGroups(card.invalid).more === null ? null : (
								<li>{cutGroups(card.invalid).more}</li>
							)}
						</ul>
					</Block>
				)}
				{card.tail.length === 0 ? null : (
					<Block title="From the rare end">
						<ul className="cards-list">
							{card.tail.map((a) => (
								<li key={a.label}>
									{a.label} (level {a.level})
									{a.about === null ? '' : `: ${a.about}`}
								</li>
							))}
						</ul>
					</Block>
				)}
				{card.near.length === 0 ? null : (
					<Block title="One typo apart">
						<ul className="cards-list">
							{card.near.map(([a, b]) => (
								<li key={`${a}|${b}`}>
									{a} / {b}
								</li>
							))}
						</ul>
					</Block>
				)}
				<p className="cards-line">{simLine(card.sim)}</p>
				<p className="cards-line">{checkedLine(card.checked)}</p>
				{noteSections(card).map((section) => (
					<Block key={section.title} title={section.title}>
						<ul className="cards-list">
							{(whole ? section.lines : cutNotes(section.lines)).map(
								(line, i) => (
									// biome-ignore lint/suspicious/noArrayIndexKey: lines can repeat and never reorder
									<li key={i}>{line}</li>
								),
							)}
						</ul>
					</Block>
				))}
				{card.problems.length === 0 ? null : (
					<Block title="Problems">
						<Problems lines={card.problems} />
					</Block>
				)}
				{cut ? (
					<div className="cards-more">
						<Button onClick={() => setWhole(!whole)}>
							{whole ? 'Show less' : 'Show the whole card'}
						</Button>
					</div>
				) : null}
			</Panel>
		</article>
	);
}

function Round({ round, cards }: { round: string; cards: Card[] }) {
	if (cards.length === 0) return null;
	return (
		<section className="cards-round">
			<h2 className="cards-h2">{round}</h2>
			{cards.map((card) => (
				<CardView key={card.id} card={card} />
			))}
		</section>
	);
}

export function Cards() {
	const [load, setLoad] = useState<Load>({ state: 'loading' });
	useEffect(() => {
		let on = true;
		fetch('/_cards.json')
			.then((r) => (r.ok ? r.json() : Promise.reject(new Error('failed'))))
			.then((body: unknown) => {
				if (!on) return;
				setLoad(
					isReply(body) ? { state: 'ready', reply: body } : { state: 'failed' },
				);
			})
			.catch(() => {
				if (on) setLoad({ state: 'failed' });
			});
		return () => {
			on = false;
		};
	}, []);

	const ended = load.state !== 'loading';
	useEffect(() => {
		if (!ended) return;
		let on = true;
		document.fonts.ready.then(() => {
			if (!on) return;
			const root = document.documentElement;
			root.dataset.overflow = String(sideways());
			root.dataset.ready = '1';
		});
		return () => {
			on = false;
		};
	}, [ended]);

	let body: ReactNode;
	if (load.state === 'loading') body = <p className="cards-line">Loading…</p>;
	else if (load.state === 'failed')
		body = <p className="cards-line">The cards could not be loaded.</p>;
	else {
		const { cards, other } = load.reply;
		body = (
			<>
				{other.length === 0 ? null : (
					<Panel title="Other problems">
						<Problems lines={other} />
					</Panel>
				)}
				{cards.length === 0 && other.length === 0 ? (
					<p className="cards-line">No prompts yet.</p>
				) : null}
				<Round
					round="Standard round"
					cards={cards.filter((c) => c.round === 'standard')}
				/>
				<Round
					round="Hard round"
					cards={cards.filter((c) => c.round === 'hard')}
				/>
			</>
		);
	}
	return (
		<main className="cards-page">
			<h1 className="cards-h1">{pageTitle(strings.name, 'prompt cards')}</h1>
			{body}
		</main>
	);
}
