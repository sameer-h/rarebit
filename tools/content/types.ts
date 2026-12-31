import type { Round } from '../../src/core/types.ts';

export const TRACKS: Record<Round, readonly string[]> = {
	standard: ['gadgets', 'web', 'companies', 'how', 'past', 'words'],
	hard: [
		'algorithms',
		'languages',
		'systems',
		'networks',
		'people',
		'constraints',
	],
};

export const WHOLE_CHECK_TRACKS: readonly string[] = ['companies', 'people'];

export type SignalName = 'panel' | 'views' | 'langs' | 'so' | 'links' | 'crowd';
export const SIGNALS: readonly SignalName[] = [
	'panel',
	'views',
	'langs',
	'so',
	'links',
	'crowd',
];

export interface Source {
	id: string;
	name: string;
	url: string | null;
	licence: string;
	attribution: string;
	version: string;
	retrieved: string;
}

export interface Entity {
	id: string;
	label: string;
	wikidata: string | null;
	aliases: string[];
	explain: { standard?: string; hard?: string };
	link: string | null;
	facts: { year?: number; country?: string; namedAfter?: string };
	lookup: { wiki?: string; so?: string; esolang?: string };
	sources: string[];
}

export interface AnswerSet {
	id: string;
	title: string;
	rule: 'registry' | 'list' | 'curated';
	scope: string;
	sources: string[];
	asOf: string;
	reviewBy: string;
	entities: Entity[];
	also: string[];
	apart: Record<string, string>;
}

export interface Shown {
	label?: string;
	line?: string;
}

export interface Prompt {
	id: string;
	round: Round;
	track: string;
	text: string;
	scope: string;
	set: string;
	only: string[] | null;
	help: string | null;
	affixes: string[];
	typos: boolean;
	exact: string[];
	extra: Record<string, string[]>;
	shown: Record<string, Shown>;
	blocked: string[];
	invalid: {
		id: string;
		forms: string[];
		reason: string;
		duringPlay: boolean;
	}[];
	eggs: string[];
	picks: string[];
	overrides: { id: string; level: number; reason: string }[];
	panelOnly: { id: string; reason: string }[];
	signals: SignalName[];
	flags: string[];
	revision: number;
	status: 'draft' | 'ready' | 'retired';
}

export interface SignalsFile {
	set: string;
	window: { from: string; to: string };
	fetched: string;
	entities: Record<
		string,
		{
			views: number | null;
			langs: number | null;
			so: number | null;
			links: number | null;
		}
	>;
}

export interface PanelRun {
	run: number;
	seed: number;
	crowd: Record<string, number>;
	familiarity: Record<string, number>;
	picks: string[];
}

export interface PanelFile {
	prompt: string;
	revision: number;
	runs: PanelRun[];
}

export interface RarityRow {
	id: string;
	signals: Partial<Record<SignalName, number>>;
	composite: number;
	rank: number;
	share: number;
	auto: number;
	flags: string[];
	level: number;
}

export interface RarityFile {
	prompt: string;
	revision: number;
	answers: RarityRow[];
}

export interface SimFile {
	prompt: string;
	inputs: string[];
	reviewed: Record<string, string>;
}

export interface CheckFile {
	set: string;
	date: string;
	checked: Record<string, string>;
}

export interface DayEntry {
	id: string;
	standard: string[];
	hard: string[];
}

export interface DaysFile {
	batches: { from: string; days: DayEntry[] }[];
}

export interface Tree {
	sources: Source[];
	sets: AnswerSet[];
	prompts: Prompt[];
	signals: SignalsFile[];
	panels: PanelFile[];
	rarity: RarityFile[];
	sims: SimFile[];
	checks: CheckFile[];
	days: DaysFile | null;
}
