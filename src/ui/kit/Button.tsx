import type { ReactNode } from 'react';

export function Button({
	children,
	onClick,
	disabled,
}: {
	children: ReactNode;
	onClick: () => void;
	disabled?: boolean;
}) {
	return (
		<button
			type="button"
			className="px-btn"
			onClick={onClick}
			disabled={disabled}
		>
			{children}
		</button>
	);
}
