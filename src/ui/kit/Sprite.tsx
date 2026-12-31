import { atlas, spriteSheet } from '../../generated/sprites.ts';

export type SpriteId = keyof typeof atlas;
export type SpriteFrame<I extends SpriteId> =
	(typeof atlas)[I]['frames'][number];

export function SpriteSheet() {
	return (
		<div
			className="px-sheet"
			aria-hidden="true"
			// biome-ignore lint/security/noDangerouslySetInnerHtml: generated, trusted markup
			dangerouslySetInnerHTML={{ __html: spriteSheet }}
		/>
	);
}

export function Sprite<I extends SpriteId>({
	id,
	frame,
	scale = 1,
}: {
	id: I;
	frame: SpriteFrame<I>;
	scale?: number;
}) {
	const info = atlas[id];
	return (
		<svg
			className="px-sprite"
			aria-hidden="true"
			style={{
				width: `calc(var(--px) * ${info.w * scale})`,
				height: `calc(var(--px) * ${info.h * scale})`,
			}}
			viewBox={`0 0 ${info.w} ${info.h}`}
			shapeRendering="crispEdges"
		>
			<use href={`#spr-${id}-${frame}`} />
		</svg>
	);
}
