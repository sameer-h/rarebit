export function PromptInput({
	value,
	onChange,
	onSubmit,
	glyph,
	label,
}: {
	value: string;
	onChange: (value: string) => void;
	onSubmit: () => void;
	glyph: string;
	label: string;
}) {
	return (
		<label className="px-input">
			<span className="px-input__glyph" aria-hidden="true">
				{glyph}
			</span>
			<input
				className="px-input__field"
				type="text"
				aria-label={label}
				value={value}
				onChange={(e) => onChange(e.target.value)}
				onKeyDown={(e) => {
					if (e.key === 'Enter' && !e.repeat) onSubmit();
				}}
				autoCapitalize="off"
				autoCorrect="off"
				spellCheck={false}
				autoComplete="off"
			/>
		</label>
	);
}
