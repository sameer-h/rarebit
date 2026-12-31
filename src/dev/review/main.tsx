import '@fontsource/departure-mono/latin-400.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../../generated/palette.css';
import { strings } from '../../theme.ts';
import '../../ui/kit.css';
import '../../ui/fx.css';
import '../../ui/home.css';
import { applyPx } from '../../ui/px.ts';
import { pageTitle } from '../../ui/text.ts';
import { Review } from './Review.tsx';

document.title = pageTitle(strings.name, 'review');
applyPx(window);

const root = document.getElementById('review-root');
if (!root) throw new Error('missing #review-root');
createRoot(root).render(
	<StrictMode>
		<Review />
	</StrictMode>,
);
