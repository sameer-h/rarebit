import '@fontsource/departure-mono/latin-400.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../../generated/palette.css';
import { strings } from '../../theme.ts';
import '../../ui/kit.css';
import '../../ui/fx.css';
import { applyPx } from '../../ui/px.ts';
import { pageTitle } from '../../ui/text.ts';
import { Gallery } from './Gallery.tsx';
import './gallery.css';

document.title = pageTitle(strings.name, 'gallery');
applyPx(window);

const root = document.getElementById('gallery-root');
if (!root) throw new Error('missing #gallery-root');
createRoot(root).render(
	<StrictMode>
		<Gallery />
	</StrictMode>,
);
