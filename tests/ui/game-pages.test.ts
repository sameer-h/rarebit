import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { gamePages } from '../../src/pages.ts';
import { strings } from '../../src/theme.ts';
import { ROUTES } from '../../tools/routes.ts';
import { shotList } from '../../tools/shots-list.ts';

function effectsOf(src: string): string[] {
	const out: string[] = [];
	let at = src.indexOf('useEffect(');
	while (at !== -1) {
		let depth = 0;
		let end = at + 'useEffect'.length;
		for (; end < src.length; end++) {
			const c = src[end];
			if (c === '(') depth += 1;
			else if (c === ')') {
				depth -= 1;
				if (depth === 0) break;
			}
		}
		out.push(src.slice(at, end + 1));
		at = src.indexOf('useEffect(', end);
	}
	return out;
}

test('the game has a home and a page per round, and the review pages have their own index', () => {
	assert.deepEqual(
		ROUTES.map((r) => r.path),
		[
			'/',
			'/standard/',
			'/hard/',
			'/about/',
			'/404.html',
			'/review.html',
			'/gallery.html',
			'/audition.html',
			'/world.html',
			'/layout.html',
		],
	);
	assert.deepEqual(
		gamePages.map((p) => [p.path, p.round]),
		[
			['/standard/', 'standard'],
			['/hard/', 'hard'],
		],
	);
	const config = readFileSync('tools/pages.ts', 'utf8');
	for (const page of ['standard/index.html', 'hard/index.html', 'review.html'])
		assert.ok(config.includes(page), page);
	assert.match(
		readFileSync('standard/index.html', 'utf8'),
		/id="standard-root"/,
	);
	assert.match(readFileSync('hard/index.html', 'utf8'), /id="hard-root"/);
	assert.equal(shotList('http://127.0.0.1:4173').length, 163);
});

test('a link never starts a round, and the page reads the day when Start is pressed', () => {
	const page = readFileSync('src/ui/game/RoundPage.tsx', 'utf8');
	assert.equal(
		page.split('game.start(').length - 1,
		1,
		'Start is called from one place',
	);
	assert.ok(page.includes('onClick={pressStart}'));
	for (const effect of effectsOf(page))
		assert.ok(
			!effect.includes('game.start(') && !effect.includes('pressStart('),
			effect.slice(0, 60),
		);
	assert.ok(
		effectsOf(
			'useEffect(() => {\n\tvoid game.start(round, false);\n}, [])',
		)[0]?.includes('game.start('),
	);
	const hook = readFileSync('src/ui/game/useGame.ts', 'utf8');
	for (const part of [
		'createGame(',
		'gameContent(browserDaily())',
		'useSyncExternalStore',
		'dayIndex(new Date())',
		'.open()',
		'.stale()',
		'visibilitychange',
	])
		assert.ok(hook.includes(part), part);
	const shell = readFileSync('src/ui/game/Shell.tsx', 'utf8');
	for (const part of [
		'<SceneCanvas',
		'CrtOverlay',
		'data-round',
		'data-stage',
		'id="game"',
		'pageFlags(',
		'strings.notice',
	])
		assert.ok(shell.includes(part), part);
});

test('a page the browser brings back from memory loads itself again', () => {
	const hook = readFileSync('src/ui/game/useGame.ts', 'utf8');
	for (const part of ["'pageshow'", '.persisted', 'location.reload()'])
		assert.ok(hook.includes(part), part);
	assert.ok(
		!readFileSync('src/ui/game/RoundPage.tsx', 'utf8').includes('pageshow'),
		'the round page no longer re-arms on its own',
	);
});

test('the first visit asks about sound before anything else, and the home screen has a real heading', () => {
	const first = readFileSync('src/ui/game/FirstVisit.tsx', 'utf8');
	for (const part of [
		'strings.first.title',
		'strings.first.withSound',
		'strings.first.muted',
		"'on'",
		"'muted'",
	])
		assert.ok(first.includes(part), part);
	const shell = readFileSync('src/ui/game/Shell.tsx', 'utf8');
	for (const part of ['<FirstVisit', "'unset'", 'setSettings('])
		assert.ok(shell.includes(part), part);
	const home = readFileSync('src/ui/game/Home.tsx', 'utf8');
	for (const part of [
		'<h1',
		'strings.name',
		'data-stage',
		'data-round',
		'useWide(',
		'strings.hardTag',
	])
		assert.ok(home.includes(part), part);
	const css = readFileSync('src/ui/game/game.css', 'utf8');
	assert.match(css, /\.game-hidden/);
	assert.doesNotMatch(css, /@media/);
	assert.ok(!css.includes('.game-stack'), 'no rule for a class nothing uses');
	assert.ok(!first.includes('<h1'), 'the sound panel is not the page heading');
	assert.ok(first.includes('<h2'));
	assert.ok(
		shell.includes('<h1') &&
			shell.includes('game-hidden') &&
			shell.includes('strings.roundName'),
	);
});

test("after the sound choice the page's heading takes focus, not a button", () => {
	const shell = readFileSync('src/ui/game/Shell.tsx', 'utf8');
	const start = shell.indexOf('const choose =');
	assert.ok(start !== -1);
	assert.ok(
		shell
			.slice(start, shell.indexOf('};', start))
			.includes('chose.current = true'),
	);
	const focus = effectsOf(shell).filter((e) => e.includes('chose.current'));
	assert.equal(focus.length, 1, 'one effect moves focus after the choice');
	for (const part of ["querySelector('h1')", 'focus({ preventScroll: true })'])
		assert.ok(focus[0]?.includes(part), part);
	for (const file of ['Home.tsx', 'RoundPage.tsx', 'Summary.tsx']) {
		const src = readFileSync(`src/ui/game/${file}`, 'utf8');
		const headings = src.split('<h1').length - 1;
		assert.ok(headings > 0, file);
		assert.equal(
			src.replace(/\s+/g, ' ').split(/<h1 [^>]*tabIndex=\{-1\}/).length - 1,
			headings,
			`${file}: every heading can take focus without joining the tab order`,
		);
	}
});

test('the round page plays through the game layer and tells the scene only what the link says', () => {
	const page = readFileSync('src/ui/game/RoundPage.tsx', 'utf8');
	for (const part of [
		'promptOf(',
		'<PlayPanel',
		'useBand(',
		'sceneCallOf(',
		'openingOf(',
		'litAfter(',
		'bitsOf(',
		"type: 'typed'",
		"type: 'submit'",
		"type: 'pick'",
		"type: 'skip'",
		"type: 'tick'",
		"type: 'hide'",
		'visibilitychange',
		'DRAFT_MAX',
		'game.listen(',
		'strings.notice.changed',
		'strings.notice.played',
	])
		assert.ok(page.includes(part), part);
	for (const direct of ['.phase ===', 'effect.type ===', '.results'])
		assert.ok(
			!page.includes(direct),
			`the page decides from the views, not from ${direct}`,
		);
	assert.ok(
		page.includes('const fast = settings.fastReveals;'),
		'a scene that is not drawing is not a fast reveal',
	);
});

test('both ways a round opens, Start and the restore, put the lights back through the link', () => {
	const page = readFileSync('src/ui/game/RoundPage.tsx', 'utf8');
	assert.equal(page.split("light({ type: 'opened' })").length - 1, 2);
	assert.ok(!page.includes('lit.current = null'));
	const restore = effectsOf(page).filter((e) => e.includes('openingOf(false'));
	assert.equal(restore.length, 1);
	assert.ok(restore[0]?.includes("light({ type: 'opened' })"));
});

test('a key during a run ends it, the next one moves on, and fast reveals skip at once', () => {
	const page = readFileSync('src/ui/game/RoundPage.tsx', 'utf8');
	for (const part of [
		'resultKey(',
		'.finish()',
		'.running()',
		'game.dismiss(',
		'fastReveals',
		'folded',
		"addEventListener('keydown'",
		"removeEventListener('keydown'",
	])
		assert.ok(page.includes(part), part);
	assert.ok(!page.includes("type: 'next'"), 'moving on goes through dismiss');
	for (const part of [
		"addEventListener('mousedown'",
		"removeEventListener('mousedown'",
		'keepsFocus(',
		'r.swallow',
	])
		assert.ok(page.includes(part), part);
});

test('a held Enter in the answer box submits once, not again on the key repeat', () => {
	const input = readFileSync('src/ui/kit/PromptInput.tsx', 'utf8');
	assert.ok(input.includes("e.key === 'Enter' && !e.repeat"));
	assert.equal(input.split('onSubmit()').length - 1, 1);
});

test('the summary shows the round, shares it and lists every answer', () => {
	const s = readFileSync('src/ui/game/Summary.tsx', 'utf8');
	for (const part of [
		'shareWay(',
		'afterShare(',
		'navigator.share',
		'clipboard.writeText',
		'isSecureContext',
		'AbortError',
		'.select()',
		'<details',
		'role="status"',
		'strings.summary.estimated',
		'strings.summary.noList',
		'strings.summary.yours',
		'href="/"',
	])
		assert.ok(s.includes(part), part);
	assert.match(s, /'missing'[\s\S]{0,120}strings\.summary\.noList/);
	assert.ok(!s.includes('execCommand'));
	const page = readFileSync('src/ui/game/RoundPage.tsx', 'utf8');
	assert.ok(page.includes('summaryOf('));
	assert.ok(page.includes('heldBand('));
	assert.ok(
		s.includes('preventScroll'),
		'the heading takes focus when the summary appears',
	);
	const css = readFileSync('src/ui/game/game.css', 'utf8');
	assert.ok(css.includes('.game-h1:focus {'), 'the heading takes focus');
	assert.ok(
		!css.includes('.game-h1:focus-visible'),
		'and shows no outline: it is not a control',
	);
});

test('the game never waits for sound, and sound starts only from a press', () => {
	const audio = readFileSync('src/ui/game/audio.ts', 'utf8');
	for (const part of [
		'unlock()',
		'.catch(',
		'setLevels(',
		'startPreset',
		'setBpm(',
	])
		assert.ok(audio.includes(part), part);
	assert.doesNotMatch(audio, /await[^;\n]*unlock\(/);
	for (const part of ['keepHearing(', 'BroadcastChannel', 'onPhone,'])
		assert.ok(audio.includes(part), part);
	assert.ok(
		readFileSync('src/ui/game/seen.ts', 'utf8').includes('(pointer: coarse)'),
	);
	assert.ok(
		readFileSync('src/pages/round.tsx', 'utf8').includes('shareSound()'),
		'every page of the game listens for the others',
	);
	const page = readFileSync('src/ui/game/RoundPage.tsx', 'utf8');
	for (const part of [
		'soundFor(',
		"type: 'started'",
		"type: 'resumed'",
		"type: 'left'",
	])
		assert.ok(page.includes(part), part);
	assert.doesNotMatch(page, /await[^;\n]*unlock\(/);
	assert.ok(page.includes('firstPress('));
	assert.ok(audio.includes('ready()'));
});

test('settings are a real dialog, save at once, and open from a panel on every screen', () => {
	const s = readFileSync('src/ui/game/Settings.tsx', 'utf8');
	for (const part of [
		'<dialog',
		'showModal()',
		'onClose',
		'aria-pressed',
		'stepLevel(',
		'fastReveals',
		'crt',
		'.focus()',
	])
		assert.ok(s.includes(part), part);
	for (const key of [
		'sound',
		'on',
		'muted',
		'music',
		'effects',
		'scanlines',
		'fast',
		'close',
	])
		assert.ok(s.includes(`strings.settings.${key}`), key);
	for (const file of ['Home.tsx', 'RoundPage.tsx', 'Summary.tsx'])
		assert.ok(
			readFileSync(`src/ui/game/${file}`, 'utf8').includes(
				'strings.settings.open',
			),
			file,
		);
	assert.ok(
		readFileSync('src/ui/game/Shell.tsx', 'utf8').includes('useSettings('),
	);
	assert.ok(s.includes('length: 4'), 'four cells, one a quarter');
	assert.ok(s.includes('i < step'), 'none lit at Off');
});

test('a key pressed inside the settings dialog is left to the dialog', () => {
	const page = readFileSync('src/ui/game/RoundPage.tsx', 'utf8');
	const start = page.indexOf('const onKey =');
	const end = page.indexOf('const onPointer =');
	assert.ok(start !== -1 && end > start, 'the key listener is found');
	const onKey = page.slice(start, end);
	assert.ok(onKey.includes('resultKey('), onKey);
	assert.ok(onKey.includes('spotOf(e.target)'), onKey);
	assert.ok(
		!onKey.includes('revealKey('),
		'the key listener decides nothing itself',
	);
	const panel = readFileSync('src/ui/game/PlayPanel.tsx', 'utf8');
	assert.ok(panel.includes('actions'));
	assert.equal(
		panel.split('className="game-row"').length - 1,
		2,
		'the actions join an existing row of buttons',
	);
	const s = readFileSync('src/ui/game/Settings.tsx', 'utf8');
	for (const part of [
		'aria-labelledby',
		'isConnected',
		'getAudio().levels(',
		'unlockSound(',
		'levelStep(',
		'strings.settings.louder',
		'strings.settings.quieter',
		'strings.settings.level',
		'aria-disabled',
	])
		assert.ok(s.includes(part), part);
	const hook = readFileSync('src/ui/game/useSettings.ts', 'utf8');
	assert.ok(hook.includes('useSyncExternalStore'));
	const round = readFileSync('src/ui/game/RoundPage.tsx', 'utf8');
	assert.ok(round.includes('cueAfterChange('));
	assert.ok(
		!readFileSync('src/ui/game/Shell.tsx', 'utf8').includes(
			'game.save.setSettings(',
		),
		'the first visit saves through the hook',
	);
});

test('the page can play a script through its own controls and report the outcome', () => {
	const page = readFileSync('src/ui/game/RoundPage.tsx', 'utf8');
	for (const part of [
		'runScript(',
		'checkScript(',
		'SCRIPTS',
		'dataset.overflow',
		'dataset.ready',
		'9000',
		'999999',
		'pageFlags(',
		'dataset.problems',
	])
		assert.ok(page.includes(part), part);
	for (const file of [
		'src/pages/round.tsx',
		'src/ui/game/Shell.tsx',
		'src/ui/game/RoundPage.tsx',
	]) {
		const flat = readFileSync(file, 'utf8').replace(/\s+/g, '');
		const reads = flat.split('pageFlags(').length - 1;
		assert.ok(reads > 0, file);
		assert.equal(
			flat.split('pageFlags(window.location.search,window.location.hostname)')
				.length - 1,
			reads,
			`${file} reads the script with the page's host`,
		);
	}
	const hands = readFileSync('src/ui/game/hands.ts', 'utf8');
	assert.ok(hands.includes('Partial<Hands>'));
	assert.ok(
		readFileSync('src/ui/game/Shell.tsx', 'utf8').includes('hands.choose'),
	);
	assert.ok(
		readFileSync('src/pages/round.tsx', 'utf8').includes('dataset.report'),
	);
});

test('only a page with the script flag offers hands or plays a script', () => {
	const page = readFileSync('src/ui/game/RoundPage.tsx', 'utf8');
	const guarded = (effect: string) =>
		effect
			.slice(effect.indexOf('{') + 1)
			.trimStart()
			.startsWith('if (flags.script === null');
	const scripted = effectsOf(page).filter(
		(e) => e.includes('startHand') || e.includes('playScript('),
	);
	assert.equal(scripted.length, 2, 'one effect offers hands, one plays');
	for (const effect of scripted)
		assert.ok(guarded(effect), effect.slice(0, 80));
	assert.equal(page.split('startHand').length - 1, 2, 'defined, then offered');
	assert.ok(page.includes('const startHand ='));
	assert.equal(page.split('playScript(').length - 1, 2, 'defined, then played');
	assert.ok(page.includes('async function playScript('));
	const shell = effectsOf(readFileSync('src/ui/game/Shell.tsx', 'utf8')).filter(
		(e) => e.includes('hands.choose'),
	);
	assert.equal(shell.length, 1);
	for (const effect of shell) assert.ok(guarded(effect), effect.slice(0, 80));
});

test('the question stands alone, and how far along the round is sits with the lights', () => {
	const panel = readFileSync('src/ui/game/PlayPanel.tsx', 'utf8');
	const top = panel.slice(
		panel.indexOf('className="game-top"'),
		panel.indexOf('<p\n'),
	);
	assert.match(top, /game-where" aria-hidden="true"/);
	assert.match(top, /strings\.play\.where\(/);
	const question = panel.slice(
		panel.indexOf('<p\n'),
		panel.indexOf('noBreakHyphens(view.text)'),
	);
	assert.match(question, /game-hidden">\s*\{strings\.play\.position\(/);
});

test('the play panel shows the mark and the line only under a result', () => {
	const panel = readFileSync('src/ui/game/PlayPanel.tsx', 'utf8');
	assert.match(panel, /view\.locked[\s\S]*game-mark-line[\s\S]*game-about/);
	assert.match(panel, /strings\.play\.egg/);
	assert.match(panel, /strings\.play\.pick/);
});

test('the summary links out safely, names each link, and builds its long list only when opened', () => {
	const summary = readFileSync('src/ui/game/Summary.tsx', 'utf8');
	assert.match(summary, /rel="noopener noreferrer"/);
	assert.match(summary, /target="_blank"/);
	assert.match(summary, /strings\.summary\.moreAbout\(/);
	assert.match(summary, /strings\.summary\.could/);
	assert.match(summary, /onToggle/);
	assert.match(summary, /strings\.summary\.noList/);
});

test('the layout page is judged on the longest text the rules allow', () => {
	const samples = readFileSync('src/dev/layout/samples.ts', 'utf8');
	const strings = [...samples.matchAll(/'((?:[^'\\]|\\.)*)'/g)].map(
		(m) => m[1] ?? '',
	);
	assert.ok(strings.some((s) => s.length === 140));
	assert.ok(strings.filter((s) => s.length === 84).length >= 2);
});

test('the summary view is held between renders and the opened list is its own memoised component', () => {
	const page = readFileSync('src/ui/game/RoundPage.tsx', 'utf8');
	assert.match(page, /useMemo\([\s\S]{0,200}summaryOf\(/);
	const summary = readFileSync('src/ui/game/Summary.tsx', 'utf8');
	assert.match(summary, /memo\(/);
	assert.match(summary, /<AnswerList groups=\{prompt\.groups\}/);
});

test('every answer in the list is a name row, a line and a link in the run of the line', () => {
	const summary = readFileSync('src/ui/game/Summary.tsx', 'utf8');
	assert.match(summary, /game-name/);
	assert.match(summary, /game-about/);
	assert.match(summary, /strings\.summary\.worth\(/);
	assert.ok(!summary.includes(".join(', ')") || summary.includes('worth('));
	const css = readFileSync('src/ui/game/game.css', 'utf8');
	assert.match(css, /\.game-run-link\s*\{/);
	assert.ok(!/\.game-run-link\s*\{[^}]*(min-height|display)/.test(css));
	assert.match(summary, /game-run-link/);
});

test('a live prompt on a phone gives up its count line, then its help line, to keep the answer box high', () => {
	const panel = readFileSync('src/ui/game/PlayPanel.tsx', 'utf8');
	assert.match(panel, /trimAfter\(/);
	assert.match(panel, /trim >= 1/);
	assert.match(panel, /trim >= 2/);
	assert.match(panel, /useWide\(\)/);
});

test('the layout samples read like real content', () => {
	const samples = readFileSync('src/dev/layout/samples.ts', 'utf8');
	const strings = [...samples.matchAll(/'((?:[^'\\]|\\.)*)'/g)].map(
		(m) => m[1] ?? '',
	);
	const prompt = strings.find((s) => s.length === 84 && s.startsWith('Name a'));
	assert.ok(prompt && !prompt.endsWith('.'));
	const help = strings.find((s) => s.length === 84 && !s.startsWith('Name a'));
	assert.ok(help?.endsWith('.'));
	const line = strings.find((s) => s.length === 140);
	assert.ok(line && !line.endsWith('.'));
});

test('the trim measures against the window height, never the visual viewport', () => {
	const panel = readFileSync('src/ui/game/PlayPanel.tsx', 'utf8');
	assert.match(panel, /window\.innerHeight/);
	assert.ok(!panel.includes('visualViewport'));
});

test('the round page reads its daily root from the script flag before it renders', () => {
	const page = readFileSync('src/pages/round.tsx', 'utf8');
	const mount = page.slice(page.indexOf('export function mountRound'));
	const read = mount.indexOf('readDailyFrom(rootFor(flags.script))');
	assert.ok(read > 0, 'mountRound sets the root from the script flag');
	assert.ok(
		read < mount.indexOf('mountGamePage('),
		'the root is set before the page renders',
	);
	const home = readFileSync('src/main.tsx', 'utf8');
	assert.ok(!home.includes('readDailyFrom'), 'the home page always reads d/');
});

test("the summary shows each question with its answer and suggestions, and folds that question's list by itself", () => {
	const s = readFileSync('src/ui/game/Summary.tsx', 'utf8');
	const theme = readFileSync('themes/rarebit/strings.ts', 'utf8');
	assert.ok(!theme.includes('Every accepted answer'));
	assert.ok(!s.includes('strings.summary.answers'));
	assert.equal(s.split('<details').length - 1, 1);
	assert.equal(strings.summary.all(101), 'All 101 answers');
	assert.ok(strings.summary.all(101).length <= 28);
	const body = s.slice(s.indexOf('export function Summary('));
	assert.equal(body.split('<details').length - 1, 0);
	const question = s.slice(
		s.indexOf('function Question('),
		s.indexOf('export function Summary('),
	);
	assert.equal(question.split('<details').length - 1, 1);
	assert.equal(question.split('<summary').length - 1, 1);
	assert.match(
		question,
		/<summary[^>]*>\s*\{strings\.summary\.all\(prompt\.count\)\}/,
	);
	assert.match(question, /useState\(false\)/);
	assert.match(question, /onToggle/);
	assert.match(
		question,
		/\{opened \? <AnswerList groups=\{prompt\.groups\} \/> : null\}/,
	);
	const before = question.slice(0, question.indexOf('<details'));
	for (const part of [
		'<h2',
		'prompt.text',
		'prompt.yours',
		'strings.summary.could',
		'<Answer ',
	])
		assert.ok(before.includes(part), part);
	assert.match(s, /view\.list === 'ready'[\s\S]{0,200}<Question /);
	assert.match(s, /'missing'[\s\S]{0,120}strings\.summary\.noList/);
	assert.equal(s.split('strings.summary.noList').length - 1, 1);
	assert.match(s, /memo\(function AnswerList\(props: \{\s*groups:/);
	assert.ok(!s.includes('<AnswerList prompts='));
});

test('a round page claims its round when first seen, a displaced page leaves, and no lock API is used', () => {
	const mount = readFileSync('src/pages/round.tsx', 'utf8');
	const seen = mount.indexOf('whenSeen(document, window,');
	const own = mount.indexOf('ownRound(round)');
	assert.ok(seen !== -1 && own > seen);
	assert.ok(mount.indexOf('mountGamePage(', own) > own);
	const hook = readFileSync('src/ui/game/useGame.ts', 'utf8');
	for (const part of [
		'takeTurns({',
		'keepFresh({',
		'phone: onPhone,',
		'fenced(raw, roundKeys(round), holding, lost)',
		'if (e.key === ownerKey(round)) lost();',
		"window.location.replace('/')",
	])
		assert.ok(hook.includes(part), part);
	const walk = (dir: string): string[] =>
		readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
			e.isDirectory() ? walk(`${dir}/${e.name}`) : [`${dir}/${e.name}`],
		);
	for (const file of walk('src'))
		if (/\.tsx?$/.test(file))
			assert.ok(!readFileSync(file, 'utf8').includes('navigator.locks'), file);
});
