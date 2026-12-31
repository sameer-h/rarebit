import '@fontsource/departure-mono/latin-400.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../../generated/palette.css';
import { strings } from '../../theme.ts';
import '../../ui/kit.css';
import '../../ui/fx.css';
import { applyPx } from '../../ui/px.ts';
import { pageTitle } from '../../ui/text.ts';
import { Audition } from './Audition.tsx';
import './audition.css';

document.title = pageTitle(strings.name, 'audition');
applyPx(window);

const root = document.getElementById('audition-root');
if (!root) throw new Error('missing #audition-root');
createRoot(root).render(
	<StrictMode>
		<Audition />
	</StrictMode>,
);
