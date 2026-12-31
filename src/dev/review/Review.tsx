import { reviewPages } from '../../pages.ts';
import { strings } from '../../theme.ts';
import { Panel } from '../../ui/kit/Panel.tsx';
import { pageTitle } from '../../ui/text.ts';

export function Review() {
	return (
		<main className="review" id="review">
			<h1 className="review-h1">{pageTitle(strings.name, 'review')}</h1>
			<p className="review-lead">
				These pages are for reviewing how the game looks, sounds and plays.
			</p>
			<Panel title="Review pages">
				<ul className="review-list">
					{reviewPages.map((page) => (
						<li key={page.path}>
							<a className="review-link" href={page.path}>
								{page.title}
							</a>
							<p className="review-about">{page.about}</p>
						</li>
					))}
				</ul>
			</Panel>
			<a className="review-link" href="/">
				Back to the game
			</a>
		</main>
	);
}
