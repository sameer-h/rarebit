import { type ReactNode, useRef } from 'react';
import { sources } from '../../generated/sources.ts';
import type { SceneHandle } from '../../scene/SceneCanvas.tsx';
import { strings } from '../../theme.ts';
import { Panel } from '../kit/Panel.tsx';
import { Shell } from './Shell.tsx';

function Section(props: {
	heading: string;
	text: string;
	children?: ReactNode;
	credit?: string;
}) {
	return (
		<section className="game-about__part">
			<h2 className="game-about__h">{props.heading}</h2>
			{props.children}
			<p>{props.text}</p>
			{props.credit === undefined ? null : <p>{props.credit}</p>}
		</section>
	);
}

export function About() {
	const handle = useRef<SceneHandle>(null);
	const about = strings.about;
	return (
		<Shell round={null} stage={3} scene={handle} scroll quiet>
			<Panel>
				<div className="game-page">
					<h1 className="game-h1" tabIndex={-1}>
						{about.title}
					</h1>
					<Section {...about.what} />
					<Section {...about.scoring} />
					<Section {...about.rarity} />
					<Section {...about.sources}>
						<ul className="game-about__list">
							{sources.map((source) => (
								<li key={source.name}>
									{source.url === null ? (
										source.name
									) : (
										<a href={source.url}>{source.name}</a>
									)}
									, {source.licence}
								</li>
							))}
						</ul>
					</Section>
					<Section {...about.made} />
					<Section {...about.data} />
					<Section {...about.independence} />
					<a className="game-small game-about__back" href="/">
						{about.home}
					</a>
				</div>
			</Panel>
		</Shell>
	);
}
