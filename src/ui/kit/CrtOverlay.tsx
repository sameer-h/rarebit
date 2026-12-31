export function CrtOverlay({ on }: { on: boolean }) {
	if (!on) return null;
	return (
		<>
			<div className="crt-glow" aria-hidden="true" />
			<div className="crt" aria-hidden="true" />
		</>
	);
}
