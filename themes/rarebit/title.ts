import type { TitleArt } from '../../src/scene/title.ts';
import { strings } from './strings.ts';

export const title: TitleArt = {
	word: strings.name.toUpperCase(),
	glyphs: {
		A: '01110/10001/10001/11111/10001/10001/10001',
		B: '11110/10001/10001/11110/10001/10001/11110',
		E: '11111/10000/10000/11110/10000/10000/11111',
		I: '11111/00100/00100/00100/00100/00100/11111',
		R: '11110/10001/10001/11110/10100/10010/10001',
		T: '11111/00100/00100/00100/00100/00100/00100',
	},
	colours: { ink: 'k0', shell: 'k2', inner: 'k1', flame: 'a2', tip: 'b7' },
};
