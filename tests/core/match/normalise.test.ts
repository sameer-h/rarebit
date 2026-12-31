import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import fc from 'fast-check';
import { normalise } from '../../../src/core/match/normalise.ts';

const table = JSON.parse(
	readFileSync('tests/fixtures/match/table.json', 'utf8'),
) as { keys: { a: string; b: string; same: boolean }[] };
const key = (s: string) => normalise(s).key;
const tokens = (s: string) => normalise(s).tokens;

test('row 35 of the design table', () => {
	for (const { a, b, same } of table.keys)
		assert.equal(key(a) === key(b), same, `${a} / ${b}`);
});
test('case, width, accents and ligatures fold away', () => {
	assert.equal(key('Ｐｙｔｈｏｎ'), 'python');
	assert.deepEqual(tokens('Łukasiewicz Møller Ångström Gödel straße ﬁle'), [
		'lukasiewicz',
		'moller',
		'angstrom',
		'godel',
		'strasse',
		'file',
	]);
	assert.equal(key('Borůvka'), 'boruvka');
});
test('invisible characters vanish without splitting a word', () => {
	assert.deepEqual(tokens('py\u2060th\u00adon\u200b'), ['python']);
});
test('apostrophes of every kind are dropped and dashes of every kind are hyphens', () => {
	assert.deepEqual(tokens('Dijkstra’s'), ['dijkstras']);
	for (const mark of ['‘', '’', 'ʼ', '′', '`', '´', '＇'])
		assert.deepEqual(
			tokens(`Dijkstra${mark}s`),
			['dijkstras'],
			`U+${mark.codePointAt(0)?.toString(16)}`,
		);
	assert.deepEqual(tokens("I'm a teapot"), ['im', 'a', 'teapot']);
	assert.deepEqual(tokens('Bellman–Ford'), ['bellman', 'ford']);
	assert.deepEqual(tokens('bellman - ford'), ['bellman', 'ford']);
});
test('a dot leads a word, sits between digits, or is a space', () => {
	assert.deepEqual(tokens('.NET'), ['dot', 'net']);
	assert.deepEqual(tokens('(.NET)'), ['dot', 'net']);
	assert.deepEqual(tokens('ASP.NET'), ['asp', 'net']);
	assert.deepEqual(tokens('HTTP/1.1'), ['http', '1.1']);
	assert.deepEqual(tokens('v1.2.3 3.14. etc.'), ['v1.2.3', '3.14', 'etc']);
});
test('hyphens at the end of a word are minus, and all others are spaces', () => {
	assert.deepEqual(tokens('C--'), ['c', 'minus', 'minus']);
	assert.deepEqual(tokens('i--;'), ['i', 'minus', 'minus']);
	assert.deepEqual(tokens('x86-64'), ['x86', '64']);
	assert.deepEqual(tokens('--help'), ['help']);
	assert.deepEqual(tokens('a---b'), ['a', 'b']);
});
test('plus, sharp, and, star are words, and every other symbol is a space', () => {
	assert.deepEqual(tokens('C++'), ['c', 'plus', 'plus']);
	assert.deepEqual(tokens('c ++'), ['c', 'plus', 'plus']);
	assert.deepEqual(tokens('C#'), ['c', 'sharp']);
	assert.deepEqual(tokens('AT&T'), ['at', 'and', 't']);
	assert.deepEqual(tokens('A*'), ['a', 'star']);
	assert.deepEqual(tokens('O(n^2)'), ['o', 'n', '2']);
	assert.deepEqual(tokens('tcp/ip x86_64 QUICKSORT!!'), [
		'tcp',
		'ip',
		'x86',
		'64',
		'quicksort',
	]);
});
test('a symbol pressed with a modifier key is named', () => {
	const named: [string, string][] = [
		['cmd+,', 'cmd plus comma'],
		['Cmd + ,', 'cmd plus comma'],
		['cmd ,', 'cmd comma'],
		['ctrl-,', 'ctrl comma'],
		['Ctrl+/', 'ctrl plus slash'],
		['cmd+`', 'cmd plus backtick'],
		['win+.', 'win plus period'],
		['Win+;', 'win plus semicolon'],
		['ctrl+[', 'ctrl plus left bracket'],
		['ctrl + ]', 'ctrl plus right bracket'],
		['ctrl+-', 'ctrl plus minus'],
		['ctrl -', 'ctrl minus'],
		['ctrl+=', 'ctrl plus equals'],
		['ctrl+\\', 'ctrl plus backslash'],
		["ctrl+'", 'ctrl plus quote'],
		['cmd+shift+?', 'cmd plus shift plus question mark'],
	];
	for (const [typed, read] of named)
		assert.equal(tokens(typed).join(' '), read, typed);
	assert.equal(key('cmd+,'), key('Cmd+Comma'));
	assert.deepEqual(tokens('ctrl++'), ['ctrl', 'plus', 'plus']);
});
test('a symbol that is not pressed with a modifier key is a space as before', () => {
	const plain: [string, string][] = [
		['ctrl+c.', 'ctrl plus c'],
		['shift.', 'shift'],
		['Disney+!', 'disney plus'],
		['google+ .', 'google plus'],
		['mission controls /', 'mission controls'],
		['ctrl+/ thing', 'ctrl plus thing'],
	];
	for (const [typed, read] of plain)
		assert.equal(tokens(typed).join(' '), read, typed);
});
test('a plus between two words is told apart from one that ends a name', () => {
	const joins = (s: string) => normalise(s).joins;
	assert.deepEqual(joins('ctrl+f9'), [1]);
	assert.deepEqual(joins('ctrl + shift + f9'), [1, 3]);
	assert.deepEqual(joins('ctrl +f9'), [1]);
	assert.deepEqual(joins('disney+ app'), []);
	assert.deepEqual(joins('C++'), []);
	assert.deepEqual(joins('c++17'), []);
	assert.deepEqual(joins('ctrl plus f9'), []);
	assert.deepEqual(joins('ctrl+,'), [1]);
});
test('articles survive, and text with no letter or digit is empty', () => {
	assert.deepEqual(tokens('a star'), ['a', 'star']);
	assert.deepEqual(tokens('the quicksort'), ['the', 'quicksort']);
	for (const s of ['', '   ', '!!!', '-', '.', '\u{1F40D}'])
		assert.deepEqual(
			normalise(s),
			{ tokens: [], key: '', joins: [] },
			JSON.stringify(s),
		);
});
test('normalising the result again changes nothing, and a key holds no space', () => {
	const unit = fc.constantFrom(..."aB1 .-+#&*'’–_/()é²".split(''));
	fc.assert(
		fc.property(fc.string({ unit, maxLength: 30 }), (s) => {
			const once = normalise(s);
			return (
				normalise(once.tokens.join(' ')).key === once.key &&
				!/\s/.test(once.key)
			);
		}),
	);
});
