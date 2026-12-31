import type { ReactNode } from 'react';

export function Panel({
	title,
	double,
	children,
}: {
	title?: string;
	double?: boolean;
	children: ReactNode;
}) {
	return (
		<section className={double ? 'px-panel px-panel--double' : 'px-panel'}>
			{title ? <h2 className="px-panel__title">{title}</h2> : null}
			{children}
		</section>
	);
}
