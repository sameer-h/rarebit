import { useEffect, useState } from 'react';

function isWide(): boolean {
	return window.innerWidth >= 700;
}

export function useWide(): boolean {
	const [wide, setWide] = useState(isWide);
	useEffect(() => {
		const onResize = () => setWide(isWide());
		window.addEventListener('resize', onResize);
		return () => window.removeEventListener('resize', onResize);
	}, []);
	return wide;
}
