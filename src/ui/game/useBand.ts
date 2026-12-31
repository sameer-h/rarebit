import { type RefObject, useEffect, useState } from 'react';
import { type Band, bandOf, visibleBottom } from '../../game/band.ts';
import { windowView } from '../../scene/SceneCanvas.tsx';

function measure(
	panel: HTMLElement | null,
	poleTop: number,
	pretend: number,
): Band {
	const dpr = window.devicePixelRatio || 1;
	const view = windowView();
	const windowH = window.innerHeight;
	const vv = window.visualViewport ?? null;
	return bandOf({
		windowH,
		panelBottom: panel ? panel.getBoundingClientRect().bottom : 0,
		visibleBottom: visibleBottom(
			vv && { height: vv.height, offsetTop: vv.offsetTop, scale: vv.scale },
			windowH,
			pretend,
		),
		cssPerScene: view.k / dpr,
		vh: view.vh,
		poleTop,
	});
}

const same = (a: Band, b: Band): boolean =>
	a.poleAt === b.poleAt &&
	a.above === b.above &&
	a.room === b.room &&
	a.show === b.show;

export function useBand(
	panel: RefObject<HTMLElement | null>,
	poleTop: number,
	pretend: number,
): Band {
	const [band, setBand] = useState(() => measure(null, poleTop, pretend));
	useEffect(() => {
		const update = () => {
			const next = measure(panel.current, poleTop, pretend);
			setBand((was) => (same(was, next) ? was : next));
		};
		update();
		const vv = window.visualViewport ?? null;
		vv?.addEventListener('resize', update);
		vv?.addEventListener('scroll', update);
		window.addEventListener('resize', update);
		const observer =
			typeof ResizeObserver === 'function' ? new ResizeObserver(update) : null;
		const watch = () => {
			observer?.disconnect();
			for (
				let el: Element | null = panel.current;
				el !== null;
				el = el.previousElementSibling
			)
				observer?.observe(el);
		};
		watch();
		const parent = panel.current?.parentElement ?? null;
		const moves =
			parent !== null && typeof MutationObserver === 'function'
				? new MutationObserver(() => {
						watch();
						update();
					})
				: null;
		if (parent !== null) moves?.observe(parent, { childList: true });
		return () => {
			vv?.removeEventListener('resize', update);
			vv?.removeEventListener('scroll', update);
			window.removeEventListener('resize', update);
			observer?.disconnect();
			moves?.disconnect();
		};
	}, [panel, poleTop, pretend]);
	return band;
}
