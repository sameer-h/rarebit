import { strings } from '../theme.ts';
import { About } from '../ui/game/About.tsx';
import { pageTitle } from '../ui/text.ts';
import { mountGamePage } from './round.tsx';

mountGamePage(
	'about-root',
	pageTitle(strings.name, strings.about.title),
	<About />,
);
