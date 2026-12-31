import {
	memo,
	type ReactNode,
	type RefObject,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from 'react';
import { afterShare, type ShareWay, shareWay } from '../../game/share.ts';
import type { SummaryAnswer, SummaryView } from '../../game/views.ts';
import { strings } from '../../theme.ts';
import { Button } from '../kit/Button.tsx';
import { Panel } from '../kit/Panel.tsx';
import { noBreakHyphens } from '../text.ts';
import { INPUT_FONT } from './PlayPanel.tsx';
import './game.css';

type Outcome = 'ok' | 'cancelled' | 'failed';

const isAbort = (e: unknown): boolean =>
	typeof e === 'object' && e !== null && 'name' in e && e.name === 'AbortError';

function fitHeight(el: HTMLTextAreaElement): void {
	el.style.height = 'auto';
	el.style.height = `${el.scrollHeight + el.offsetHeight - el.clientHeight}px`;
}

function useFitted(
	area: RefObject<HTMLTextAreaElement | null>,
	text: string,
): void {
	useLayoutEffect(() => {
		const el = area.current;
		if (el === null || text === '') return;
		let on = true;
		let width = -1;
		const fit = () => {
			if (on) fitHeight(el);
		};
		fit();
		const observer =
			typeof ResizeObserver === 'function'
				? new ResizeObserver(() => {
						if (el.clientWidth === width) return;
						width = el.clientWidth;
						fit();
					})
				: null;
		observer?.observe(el);
		window.addEventListener('resize', fit);
		void document.fonts.ready.then(fit);
		return () => {
			on = false;
			observer?.disconnect();
			window.removeEventListener('resize', fit);
		};
	}, [area, text]);
}

function Answer(props: { answer: SummaryAnswer; yours: boolean }): ReactNode {
	const { answer } = props;
	return (
		<li>
			<span className="game-name">
				{props.yours ? (
					<span className="game-mark">{strings.summary.yours}</span>
				) : null}
				<span>{answer.label}</span>
				{answer.mark === null ? null : (
					<span className="game-mark">
						{answer.mark === 'egg' ? strings.summary.egg : strings.summary.pick}
					</span>
				)}
			</span>
			{answer.about === null && answer.link === null ? null : (
				<p className="game-about">
					{answer.about === null ? null : noBreakHyphens(answer.about)}
					{answer.about === null || answer.link === null ? null : ' '}
					{answer.link === null ? null : (
						<a
							className="game-run-link"
							href={answer.link}
							target="_blank"
							rel="noopener noreferrer"
							aria-label={strings.summary.moreAbout(answer.label)}
						>
							{strings.summary.more}
						</a>
					)}
				</p>
			)}
		</li>
	);
}

const AnswerList = memo(function AnswerList(props: {
	groups: SummaryView['prompts'][number]['groups'];
}): ReactNode {
	return props.groups.map((group) => (
		<section key={group.bits} className="game-answers__group">
			<h3 className="game-h3">
				<span
					className={`px-light px-light--${group.bits}`}
					aria-hidden="true"
				/>
				{strings.summary.bits(group.bits)}
			</h3>
			<ul className="game-list">
				{group.answers.map((answer, j) => (
					// biome-ignore lint/suspicious/noArrayIndexKey: a group's answers are a fixed list in a fixed order, and labels may repeat
					<Answer key={j} answer={answer} yours={false} />
				))}
			</ul>
		</section>
	));
});

function Question(props: {
	prompt: SummaryView['prompts'][number];
}): ReactNode {
	const { prompt } = props;
	const [opened, setOpened] = useState(false);
	return (
		<section className="game-answers__prompt">
			<h2 className="game-h2">{noBreakHyphens(prompt.text)}</h2>
			{prompt.yours === null ? null : (
				<ul className="game-list game-list--yours">
					<Answer answer={prompt.yours} yours={true} />
				</ul>
			)}
			{prompt.could.length === 0 ? null : (
				<p className="game-could">
					{strings.summary.could}{' '}
					{prompt.could
						.map((c) => strings.summary.worth(c.label, c.bits))
						.join(', ')}
				</p>
			)}
			<details
				className="game-answers"
				onToggle={(e) => {
					if (e.currentTarget.open) setOpened(true);
				}}
			>
				<summary className="game-more">
					{strings.summary.all(prompt.count)}
				</summary>
				{opened ? <AnswerList groups={prompt.groups} /> : null}
			</details>
		</section>
	);
}

export function Summary(props: {
	view: SummaryView;
	notices: string[];
	onSettings(): void;
}): ReactNode {
	const { view, notices } = props;
	const hard = view.round === 'hard';
	const heading = useRef<HTMLHeadingElement>(null);
	const area = useRef<HTMLTextAreaElement>(null);
	const busy = useRef(false);
	const [said, setSaid] = useState('');
	useFitted(area, view.share);

	useEffect(() => {
		heading.current?.focus({ preventScroll: true });
	}, []);

	const select = () => {
		const el = area.current;
		if (el === null) return;
		el.focus();
		el.select();
		el.setSelectionRange(0, el.value.length);
	};

	const attempt = (way: ShareWay): Promise<Outcome> => {
		const text = view.share;
		try {
			if (way === 'share')
				return navigator.share({ text }).then(
					(): Outcome => 'ok',
					(e: unknown): Outcome => (isAbort(e) ? 'cancelled' : 'failed'),
				);
			if (way === 'copy')
				return navigator.clipboard.writeText(text).then(
					(): Outcome => 'ok',
					(): Outcome => 'failed',
				);
			select();
			return Promise.resolve('ok');
		} catch {
			return Promise.resolve('failed');
		}
	};

	const pressShare = async () => {
		if (busy.current) return;
		busy.current = true;
		setSaid('');
		const can = {
			share: typeof navigator.share === 'function',
			clipboard:
				typeof navigator.clipboard === 'object' &&
				navigator.clipboard !== null &&
				typeof navigator.clipboard.writeText === 'function',
			secure: window.isSecureContext,
		};
		try {
			let way: ShareWay | null = shareWay(can);
			while (way !== null) {
				const outcome = await attempt(way);
				const after = afterShare(way, outcome, can);
				if (after.say !== null) setSaid(after.say);
				way = after.next;
			}
		} finally {
			busy.current = false;
		}
	};

	return (
		<Panel double={hard}>
			<h1 className="game-h1 game-h1--tagged" ref={heading} tabIndex={-1}>
				{strings.roundName[view.round]}
				{hard ? (
					<span className="game-tag" aria-hidden="true">
						{strings.hardTag}
					</span>
				) : null}
			</h1>
			{notices.map((text) => (
				<p key={text} className="game-sum-note">
					{text}
				</p>
			))}
			<p className="game-sum-total">
				<span>{view.total}</span>
				<span>{view.rank}</span>
			</p>
			<textarea
				ref={area}
				className="game-share"
				style={INPUT_FONT}
				aria-label={strings.summary.shareText}
				value={view.share}
				rows={2}
				readOnly
			/>
			<div className="game-row">
				<Button onClick={pressShare}>{strings.summary.share}</Button>
				<Button onClick={props.onSettings}>{strings.settings.open}</Button>
			</div>
			<p className="game-said" role="status">
				{said}
			</p>
			{view.list === 'ready' ? (
				view.prompts.map((prompt, i) => (
					// biome-ignore lint/suspicious/noArrayIndexKey: the round's prompts are a fixed list in a fixed order
					<Question key={i} prompt={prompt} />
				))
			) : view.list === 'missing' ? (
				<p className="game-sum-note">{strings.summary.noList}</p>
			) : null}
			<p className="game-sum-note">{strings.summary.estimated}</p>
			<a className="game-small" href="/">
				{strings.summary.home}
			</a>
		</Panel>
	);
}
