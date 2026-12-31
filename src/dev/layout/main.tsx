import '@fontsource/departure-mono/latin-400.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../../generated/palette.css';
import { strings } from '../../theme.ts';
import '../../ui/kit.css';
import '../../ui/fx.css';
import { applyPx } from '../../ui/px.ts';
import { pageTitle } from '../../ui/text.ts';
import { Layout } from './Layout.tsx';
import './layout.css';

document.documentElement.dataset.report = '1';
document.title = pageTitle(strings.name, 'play layout');
applyPx(window);

const root = document.getElementById('layout-root');
if (!root) throw new Error('missing #layout-root');
createRoot(root).render(
	<StrictMode>
		<Layout />
	</StrictMode>,
);
