import { strings } from '../theme.ts';
import { NotFound } from '../ui/game/NotFound.tsx';
import { mountGamePage } from './round.tsx';

mountGamePage('notfound-root', strings.name, <NotFound />);
