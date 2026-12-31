import type { KeyValueStore } from '../ports/store.ts';
import { type DayRecord, isDayRecord } from './history.ts';
import { isRoundState, type RoundState } from './round.ts';
import { ROUNDS, type Round } from './types.ts';

export const SCHEMA = 1;

export interface Settings {
	sound: 'unset' | 'on' | 'muted';
	music: number;
	effects: number;
	crt: boolean;
	fastReveals: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
	sound: 'unset',
	music: 1,
	effects: 1,
	crt: true,
	fastReveals: false,
};

export interface Migration {
	from: number;
	apply(dump: Record<string, string>): Record<string, string>;
}

export type SaveMode = 'ok' | 'readonly' | 'memory';

export interface Save {
	readonly mode: SaveMode;
	settings(): Settings;
	setSettings(patch: Partial<Settings>): void;
	active(round: Round): RoundState | null;
	setActive(round: Round, state: RoundState | null): void;
	history(round: Round): DayRecord[];
	addDay(round: Round, record: DayRecord): void;
}

const META = 'rb.meta';
const SETTINGS = 'rb.settings';
const activeKey = (round: Round) => `rb.active.${round}`;
const historyKey = (round: Round) => `rb.history.${round}`;
const corruptKey = (round: Round) => `rb.corrupt.history.${round}`;
const DATA_KEYS = [
	SETTINGS,
	...ROUNDS.flatMap((r) => [activeKey(r), historyKey(r)]),
];
export const roundKeys = (round: Round): string[] => [
	activeKey(round),
	historyKey(round),
];
const SOUNDS: readonly string[] = ['unset', 'on', 'muted'];

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
const isRecord = (v: unknown): v is Record<string, unknown> =>
	typeof v === 'object' && v !== null && !Array.isArray(v);

function parse(
	text: string | undefined,
): { ok: true; value: unknown } | { ok: false } {
	if (text === undefined) return { ok: false };
	try {
		return { ok: true, value: JSON.parse(text) };
	} catch {
		return { ok: false };
	}
}

function readSettings(text: string | undefined): Settings {
	const parsed = parse(text);
	const raw = parsed.ok && isRecord(parsed.value) ? parsed.value : {};
	const num = (v: unknown, fallback: number) =>
		typeof v === 'number' && Number.isFinite(v) ? clamp01(v) : fallback;
	return {
		sound:
			typeof raw.sound === 'string' && SOUNDS.includes(raw.sound)
				? (raw.sound as Settings['sound'])
				: DEFAULT_SETTINGS.sound,
		music: num(raw.music, DEFAULT_SETTINGS.music),
		effects: num(raw.effects, DEFAULT_SETTINGS.effects),
		crt: typeof raw.crt === 'boolean' ? raw.crt : DEFAULT_SETTINGS.crt,
		fastReveals:
			typeof raw.fastReveals === 'boolean'
				? raw.fastReveals
				: DEFAULT_SETTINGS.fastReveals,
	};
}

function readVersion(text: string | undefined, schema: number): number {
	const parsed = parse(text);
	if (parsed.ok && isRecord(parsed.value)) {
		const v = parsed.value.v;
		if (typeof v === 'number' && v >= 1 && (Number.isInteger(v) || v > schema))
			return v;
	}
	return 1;
}

function migrate(
	dump: Record<string, string>,
	from: number,
	schema: number,
	migrations: readonly Migration[],
): Record<string, string> | null {
	let current = dump;
	for (let v = from; v < schema; v++) {
		const step = migrations.find((m) => m.from === v);
		if (!step) return null;
		try {
			const next: unknown = step.apply({ ...current });
			if (!isRecord(next)) return null;
			const kept: Record<string, string> = {};
			for (const key of DATA_KEYS) {
				const value = next[key];
				if (value === undefined) continue;
				if (typeof value !== 'string') return null;
				kept[key] = value;
			}
			current = kept;
		} catch {
			return null;
		}
	}
	return current;
}

export function openSave(
	store: KeyValueStore,
	options: { schema?: number; migrations?: Migration[] } = {},
): Save {
	const schema = options.schema ?? SCHEMA;
	const desired = new Map<string, string | null>();
	const unsaved = new Set<string>();
	let readonly = false;
	let readFailed = false;
	let metaNeeded = true;
	let metaLast = false;

	let metaText: string | undefined;
	let dump: Record<string, string> = {};
	const read = (key: string) => {
		const v: unknown = store.getItem(key);
		return typeof v === 'string' ? v : undefined;
	};
	try {
		metaText = read(META);
		for (const key of DATA_KEYS) {
			const v = read(key);
			if (v !== undefined) dump[key] = v;
		}
	} catch {
		readFailed = true;
		metaText = undefined;
		dump = {};
	}

	function flush() {
		if (readonly || readFailed) return;
		const order = [...unsaved].filter((k) => k !== META);
		if (unsaved.has(META)) order.push(META);
		for (const key of order) {
			if (key === META && metaLast && unsaved.size > 1) continue;
			const round = ROUNDS.find((r) => historyKey(r) === key);
			if (round !== undefined && unsaved.has(corruptKey(round))) continue;
			const text = desired.get(key);
			try {
				if (text === null || text === undefined) store.removeItem(key);
				else store.setItem(key, text);
				unsaved.delete(key);
				if (key === META) metaLast = false;
			} catch {
				unsaved.add(key);
			}
		}
	}

	function queue(key: string, text: string | null) {
		desired.set(key, text);
		unsaved.add(key);
	}

	function ensureMeta() {
		if (!metaNeeded) return;
		metaNeeded = false;
		queue(META, JSON.stringify({ v: schema }));
	}

	function put(key: string, text: string | null) {
		if (readonly) return;
		queue(key, text);
		ensureMeta();
	}

	if (!readFailed) {
		const version = readVersion(metaText, schema);
		if (version > schema) {
			readonly = true;
		} else if (version < schema) {
			const migrated = migrate(dump, version, schema, options.migrations ?? []);
			if (migrated === null) {
				readonly = true;
			} else {
				for (const key of DATA_KEYS) {
					if (migrated[key] !== dump[key]) queue(key, migrated[key] ?? null);
				}
				dump = migrated;
				metaLast = true;
				ensureMeta();
			}
		} else {
			const mark = parse(metaText);
			metaNeeded = !(
				mark.ok &&
				isRecord(mark.value) &&
				mark.value.v === schema
			);
		}
	}

	let settings = DEFAULT_SETTINGS;
	let actives: Record<Round, RoundState | null> = {
		standard: null,
		hard: null,
	};
	let histories: Record<Round, DayRecord[]> = { standard: [], hard: [] };
	const backups: Array<[string, string]> = [];
	const wrote = new Set<string>();

	function load(source: Record<string, string>) {
		settings = readSettings(source[SETTINGS]);
		actives = { standard: null, hard: null };
		histories = { standard: [], hard: [] };
		backups.length = 0;
		for (const round of ROUNDS) {
			const active = parse(source[activeKey(round)]);
			actives[round] =
				active.ok && isRoundState(active.value) ? active.value : null;
			const history = parse(source[historyKey(round)]);
			const text = source[historyKey(round)];
			if (history.ok && Array.isArray(history.value)) {
				histories[round] = history.value.filter(isDayRecord);
				if (
					histories[round].length !== history.value.length &&
					text !== undefined
				) {
					backups.push([corruptKey(round), text]);
				}
			} else if (text !== undefined) {
				backups.push([corruptKey(round), text]);
			}
		}
	}
	load(dump);

	if (!readonly && !readFailed) {
		try {
			for (const [key, text] of backups) {
				if (read(key) === undefined) queue(key, text);
			}
		} catch {
			readFailed = true;
			desired.clear();
			unsaved.clear();
			load({});
		}
	}
	flush();

	return {
		get mode(): SaveMode {
			if (readonly) return 'readonly';
			return readFailed || unsaved.size > 0 ? 'memory' : 'ok';
		},
		settings: () => ({ ...settings }),
		setSettings(patch) {
			const next = { ...settings };
			if (typeof patch.sound === 'string' && SOUNDS.includes(patch.sound))
				next.sound = patch.sound;
			if (typeof patch.music === 'number' && Number.isFinite(patch.music))
				next.music = clamp01(patch.music);
			if (typeof patch.effects === 'number' && Number.isFinite(patch.effects))
				next.effects = clamp01(patch.effects);
			if (typeof patch.crt === 'boolean') next.crt = patch.crt;
			if (typeof patch.fastReveals === 'boolean')
				next.fastReveals = patch.fastReveals;
			settings = next;
			put(SETTINGS, JSON.stringify(settings));
			flush();
		},
		active: (round) => actives[round],
		setActive(round, state) {
			actives[round] = state;
			put(activeKey(round), state === null ? null : JSON.stringify(state));
			flush();
		},
		history: (round) => [...histories[round]],
		addDay(round, record) {
			const key = historyKey(round);
			let base = histories[round];
			if (!readonly && !readFailed) {
				try {
					const text = unsaved.has(key) ? desired.get(key) : read(key);
					const parsed = parse(text ?? undefined);
					base =
						parsed.ok && Array.isArray(parsed.value)
							? parsed.value.filter(isDayRecord)
							: [];
				} catch {
					base = histories[round];
				}
			}
			const mark = `${round}:${record.day}`;
			const kept = base.find((r) => r.day === record.day);
			const cutShort = kept?.closed === true && !record.closed;
			if (kept !== undefined && !wrote.has(mark) && !cutShort) {
				histories[round] = base;
				return;
			}
			wrote.add(mark);
			const list = base.filter((r) => r.day !== record.day);
			const at = list.findIndex((r) => r.day > record.day);
			list.splice(at === -1 ? list.length : at, 0, record);
			histories[round] = list;
			put(key, JSON.stringify(list));
			flush();
		},
	};
}
