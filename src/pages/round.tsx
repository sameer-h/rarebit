import '@fontsource/departure-mono/latin-400.css';
import { type ReactNode, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import type { Round } from '../core/types.ts';
import '../generated/palette.css';
import { strings } from '../theme.ts';
import '../ui/kit.css';
import '../ui/fx.css';
import '../ui/game/game.css';
import { rootFor } from '../game/script.ts';
import { shareSound } from '../ui/game/audio.ts';
import { readDailyFrom } from '../ui/game/dailyRoot.ts';
import { RoundPage } from '../ui/game/RoundPage.tsx';
import { whenSeen } from '../ui/game/seen.ts';
import { ownRound } from '../ui/game/useGame.ts';
import { pageFlags } from '../ui/pictures.ts';
import { applyPx } from '../ui/px.ts';
import { pageTitle } from '../ui/text.ts';

export function mountGamePage(
	id: string,
	title: string,
	page: ReactNode,
): void {
	const flags = pageFlags(window.location.search, window.location.hostname);
	if (flags.pictures && flags.script === null)
		document.documentElement.dataset.report = '1';
	document.title = title;
	applyPx(window);
	const root = document.getElementById(id);
	if (!root) throw new Error(`missing #${id}`);
	shareSound();
	createRoot(root).render(<StrictMode>{page}</StrictMode>);
}

export function mountRound(round: Round): void {
	const flags = pageFlags(window.location.search, window.location.hostname);
	readDailyFrom(rootFor(flags.script));
	if (flags.script !== null) document.documentElement.dataset.report = '1';
	whenSeen(document, window, () => {
		ownRound(round);
		mountGamePage(
			`${round}-root`,
			pageTitle(strings.name, strings.roundName[round]),
			<RoundPage round={round} />,
		);
	});
}
