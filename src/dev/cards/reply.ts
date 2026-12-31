export interface Card {
	id: string;
	round: 'standard' | 'hard';
	track: string;
	status: string;
	text: string;
	scope: string;
	flags: string[];
	help: string | null;
	count: number;
	noLink: number;
	levels: { level: number; answers: number; share: number; target: number }[];
	top: { label: string; level: number }[];
	picks: string[];
	eggs: { label: string; about: string | null }[];
	invalid: { forms: string[]; reason: string; duringPlay: boolean }[];
	tail: { label: string; level: number; about: string | null }[];
	near: [string, string][];
	sim: {
		inputs: number;
		rejected: number | null;
		unreviewed: number | null;
		noise: number | null;
	} | null;
	checked: { done: number; of: number };
	wording: string[];
	panelOnly: { label: string; reason: string }[];
	names: string[];
	problems: string[];
}

export interface Reply {
	cards: Card[];
	other: string[];
}

type Bag = Record<string, unknown>;

const bag = (v: unknown): v is Bag => typeof v === 'object' && v !== null;
const str = (v: unknown): v is string => typeof v === 'string';
const num = (v: unknown): v is number =>
	typeof v === 'number' && Number.isFinite(v);
const whole = (v: unknown): v is number => num(v) && Number.isInteger(v);
const list = (v: unknown, each: (item: unknown) => boolean): boolean =>
	Array.isArray(v) && v.every(each);
const orNull = (v: unknown, ok: (x: unknown) => boolean): boolean =>
	v === null || ok(v);

const isLevel = (v: unknown): boolean =>
	bag(v) && whole(v.level) && whole(v.answers) && num(v.share) && num(v.target);
const isTop = (v: unknown): boolean => bag(v) && str(v.label) && whole(v.level);
const isEgg = (v: unknown): boolean =>
	bag(v) && str(v.label) && orNull(v.about, str);
const isWrong = (v: unknown): boolean =>
	bag(v) &&
	list(v.forms, str) &&
	str(v.reason) &&
	typeof v.duringPlay === 'boolean';
const isTail = (v: unknown): boolean =>
	bag(v) && str(v.label) && whole(v.level) && orNull(v.about, str);
const isPair = (v: unknown): boolean =>
	Array.isArray(v) && v.length === 2 && v.every(str);
const isSim = (v: unknown): boolean =>
	v === null ||
	(bag(v) &&
		whole(v.inputs) &&
		orNull(v.rejected, whole) &&
		orNull(v.unreviewed, whole) &&
		orNull(v.noise, whole));
const isRanked = (v: unknown): boolean =>
	bag(v) && str(v.label) && str(v.reason);
const isChecked = (v: unknown): boolean =>
	bag(v) && whole(v.done) && whole(v.of);

function isCard(v: unknown): boolean {
	return (
		bag(v) &&
		str(v.id) &&
		(v.round === 'standard' || v.round === 'hard') &&
		str(v.track) &&
		str(v.status) &&
		str(v.text) &&
		str(v.scope) &&
		list(v.flags, str) &&
		orNull(v.help, str) &&
		whole(v.count) &&
		whole(v.noLink) &&
		list(v.levels, isLevel) &&
		list(v.top, isTop) &&
		list(v.picks, str) &&
		list(v.eggs, isEgg) &&
		list(v.invalid, isWrong) &&
		list(v.tail, isTail) &&
		list(v.near, isPair) &&
		isSim(v.sim) &&
		isChecked(v.checked) &&
		list(v.wording, str) &&
		list(v.panelOnly, isRanked) &&
		list(v.names, str) &&
		list(v.problems, str)
	);
}

export function isReply(value: unknown): value is Reply {
	return bag(value) && list(value.cards, isCard) && list(value.other, str);
}
