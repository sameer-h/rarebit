import '@fontsource/departure-mono/latin-400.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../../generated/palette.css';
import { strings } from '../../theme.ts';
import '../../ui/kit.css';
import '../../ui/fx.css';
import { applyPx } from '../../ui/px.ts';
import { pageTitle } from '../../ui/text.ts';
import '../gallery/gallery.css';
import { runCheck } from './check.ts';
import { World } from './World.tsx';
import './world.css';

document.title = pageTitle(strings.name, 'world');
applyPx(window);

const root = document.getElementById('world-root');
if (!root) throw new Error('missing #world-root');
if (new URLSearchParams(window.location.search).has('check'))
	void runCheck(root);
else
	createRoot(root).render(
		<StrictMode>
			<World />
		</StrictMode>,
	);
