export function sideways(): number {
	const page = Math.max(
		0,
		document.documentElement.scrollWidth - window.innerWidth,
	);
	let panels = 0;
	for (const el of document.getElementsByClassName('game-panel')) {
		const box = el.getBoundingClientRect();
		panels = Math.max(panels, box.right - window.innerWidth, -box.left);
	}
	return page + Math.ceil(panels);
}

export const timerTurn = (): Promise<void> =>
	new Promise<void>((resolve) => {
		setTimeout(resolve, 0);
	});
