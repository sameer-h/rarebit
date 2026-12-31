import { mountGamePage } from './pages/round.tsx';
import { strings } from './theme.ts';
import { Home } from './ui/game/Home.tsx';

mountGamePage('root', strings.name, <Home />);
