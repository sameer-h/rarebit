import { useState } from 'react';
import type { Round, Stage } from '../../core/types.ts';
import { strings } from '../../theme.ts';
import { LightRow } from '../../ui/kit/LightRow.tsx';
import { Panel } from '../../ui/kit/Panel.tsx';
import { PromptInput } from '../../ui/kit/PromptInput.tsx';
import { Sprite } from '../../ui/kit/Sprite.tsx';
import { TimerBar } from '../../ui/kit/TimerBar.tsx';
import { noBreakHyphens } from '../../ui/text.ts';

// Placeholder copy for the mock screens. Not game content.
export const sample = {
	prompt: 'Name a web browser',
	help: 'Any app for browsing the web. Google is a search engine, not a browser.',
	count: '137 accepted answers',
	answer: 'vivaldi',
	explanation: "Browser from Opera's co-founder, built for tinkerers",
};

const clock: Record<Round, { seconds: number; total: number }> = {
	standard: { seconds: 32, total: 45 },
	hard: { seconds: 21, total: 30 },
};

// One play screen, recoloured by the generated palette for its stage and round.
export function MockScreen({ stage, round }: { stage: Stage; round: Round }) {
	const [answer, setAnswer] = useState(sample.answer);
	const hard = round === 'hard';
	return (
		<div className="gal-mock" data-stage={stage} data-round={round}>
			<Panel double={hard}>
				<div className="gal-mock__top">
					<LightRow lit={5} />
					{hard ? <span className="gal-tag">{strings.hardTag}</span> : null}
				</div>
				<div className="gal-mock__rabbit">
					<Sprite id="rabbit" frame="idle" scale={2} />
				</div>
				<p className="gal-mock__prompt">{noBreakHyphens(sample.prompt)}</p>
				<p className="gal-mock__help">{noBreakHyphens(sample.help)}</p>
				<p className="gal-mock__help">{sample.count}</p>
				<TimerBar {...clock[round]} />
				<div className="gal-mock__answer">
					<PromptInput
						value={answer}
						onChange={setAnswer}
						onSubmit={() => {}}
						glyph={strings.promptGlyph[round]}
						label={`${strings.answerLabel}, stage ${stage}, ${round} round`}
					/>
				</div>
				<p className="gal-mock__explain">
					{noBreakHyphens(sample.explanation)}
				</p>
			</Panel>
		</div>
	);
}
