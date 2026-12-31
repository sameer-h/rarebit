import { fieldsData } from '../../src/generated/places/fields.ts';
import type { SceneTheme } from '../../src/scene/place.ts';
import { fieldsMeta } from './places/fields/meta.ts';
import { rabbit } from './rabbit/index.ts';
import { title } from './title.ts';

export const scene: SceneTheme = {
	place: {
		meta: fieldsMeta,
		data: fieldsData,
		url: new URL('../../src/generated/places/fields.bin', import.meta.url).href,
	},
	actor: rabbit,
	title,
};
