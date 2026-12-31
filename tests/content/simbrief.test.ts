import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AUDIENCE } from '../../tools/content/panel.ts';
import { simBrief } from '../../tools/content/simbrief.ts';
import { readyTree } from './sample.ts';

for (const [round, seconds] of [
	['hard', 30],
	['standard', 45],
] as const) {
	test(`the sim brief for a ${round} prompt names its text, audience and ${seconds} seconds`, () => {
		const tree = readyTree({ round });
		const prompt = tree.prompts[0];
		assert.ok(prompt);
		const brief = simBrief(prompt);
		assert.ok(brief.includes(`The prompt is:\n\n${prompt.text}\n\n`));
		assert.ok(
			brief.includes(`The players are ${AUDIENCE[round]}.\n\nYour job:`),
		);
		assert.ok(brief.includes(`has ${seconds} seconds,`));
		assert.ok(
			brief.endsWith(
				'Reply with one JSON array of exactly 300 strings and nothing else, for example ["first answer", "second answer"]. Count them before you finish.',
			),
		);
		assert.ok(!brief.includes('named in your instructions'));
	});
}

test('the sim brief gives no answer away', () => {
	const tree = readyTree();
	const prompt = tree.prompts[0];
	assert.ok(prompt);
	const brief = simBrief(prompt).toLowerCase();
	const set = tree.sets.find((s) => s.id === prompt.set);
	assert.ok(set);
	const secrets = [
		prompt.id,
		prompt.set,
		...set.entities.flatMap((e) => [e.id, e.label, ...e.aliases]),
		...prompt.invalid.flatMap((i) => [i.id, ...i.forms]),
		...(prompt.help === null ? [] : [prompt.help]),
	];
	for (const secret of secrets) {
		assert.ok(
			!brief.includes(secret.toLowerCase()),
			`the brief contains "${secret}"`,
		);
	}
});

function otherTopic(affixes: string[]) {
	const tree = readyTree({ round: 'standard' });
	const prompt = tree.prompts[0];
	assert.ok(prompt);
	return {
		...prompt,
		id: 's-web-browser',
		text: 'Name a web browser',
		scope: 'Any program people use to open web pages.',
		affixes,
	};
}

test('the sim brief for a prompt on another topic says nothing about sorting', () => {
	const brief = simBrief(otherTopic(['browser', 'web', 'app'])).toLowerCase();
	for (const word of ['sort', 'algorithm', 'data structure']) {
		assert.ok(!brief.includes(word), `the brief contains "${word}"`);
	}
	assert.ok(
		brief.includes(
			'- some will use another name, an abbreviation, or add or drop a word.',
		),
	);
	for (const word of ['browser', 'web', 'app']) {
		assert.ok(!brief.includes(`"${word}"`), `the brief names "${word}"`);
	}
	assert.ok(
		brief.includes(
			'- some will give something near the topic that is not what the prompt asks for, but that a real player might well believe is right.',
		),
	);
});

test("the sim brief holds none of the prompt's affix words", () => {
	const brief = simBrief(otherTopic(['apple', 'brand']));
	assert.ok(!brief.includes('apple'));
	assert.ok(!brief.includes('brand'));
	assert.ok(
		brief.includes(
			'- Some will use another name, an abbreviation, or add or drop a word.',
		),
	);
});

test('the sim brief with no affixes leaves the clause about words out', () => {
	const brief = simBrief(otherTopic([]));
	assert.ok(
		brief.includes('- Some will use another name or an abbreviation.\n'),
	);
	assert.ok(!brief.includes('""'));
	assert.ok(!brief.includes('such as'));
});
