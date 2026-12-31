import '@fontsource/departure-mono/latin-400.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../../generated/palette.css';
import { strings } from '../../theme.ts';
import '../../ui/kit.css';
import '../../ui/fx.css';
import { applyPx } from '../../ui/px.ts';
import { pageTitle } from '../../ui/text.ts';
import { Cards } from './Cards.tsx';
import './cards.css';

document.documentElement.dataset.report = '1';
document.title = pageTitle(strings.name, 'prompt cards');
applyPx(window);

const root = document.getElementById('cards-root');
if (!root) throw new Error('missing #cards-root');
createRoot(root).render(
	<StrictMode>
		<Cards />
	</StrictMode>,
);
