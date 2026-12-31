import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import {
	dayIndex,
	dayKey,
	dayNumber,
	parseDayKey,
} from '../../src/core/day.ts';

function inZone<T>(tz: string, fn: () => T): T {
	const had = Object.hasOwn(process.env, 'TZ');
	const previous = process.env.TZ;
	process.env.TZ = tz;
	try {
		return fn();
	} finally {
		if (had) process.env.TZ = previous;
		else delete process.env.TZ;
	}
}

test('the day is the local calendar date, so one instant is two days in two places', () => {
	const instant = new Date('2026-12-16T03:00:00Z');
	assert.equal(
		inZone('America/New_York', () => dayIndex(instant)),
		20_802,
	);
	assert.equal(
		inZone('Pacific/Pago_Pago', () => dayIndex(instant)),
		20_802,
	);
	assert.equal(
		inZone('Pacific/Kiritimati', () => dayIndex(instant)),
		20_803,
	);
	assert.equal(
		inZone('Asia/Kolkata', () => dayIndex(instant)),
		20_803,
	);
});

test('a 23-hour day and a 25-hour day are each one day', () => {
	inZone('America/New_York', () => {
		assert.deepEqual(
			[7, 8, 9].map((d) => dayIndex(new Date(2026, 2, d, 23, 30))),
			[20_519, 20_520, 20_521],
		);
		assert.equal(dayIndex(new Date(2026, 2, 8, 0, 30)), 20_520);
		assert.deepEqual(
			[
				new Date(2026, 9, 31, 0, 30),
				new Date(2026, 10, 1, 0, 30),
				new Date(2026, 10, 1, 23, 30),
				new Date(2026, 10, 2, 0, 30),
			].map(dayIndex),
			[20_757, 20_758, 20_758, 20_759],
		);
	});
});

test('over three years in nine zones, each local date follows the one before by exactly one', () => {
	const zones = [
		'America/New_York',
		'Pacific/Kiritimati',
		'Pacific/Pago_Pago',
		'Asia/Kolkata',
		'Europe/London',
		'Australia/Lord_Howe',
		'America/St_Johns',
		'Asia/Kathmandu',
		'Pacific/Chatham',
	];
	for (const tz of zones)
		inZone(tz, () => {
			const first = dayIndex(new Date(2026, 0, 1));
			for (let k = 0; k < 1100; k++)
				for (const [h, m] of [
					[0, 0],
					[0, 30],
					[1, 59],
					[2, 30],
					[12, 0],
					[23, 59],
				] as const)
					assert.equal(
						dayIndex(new Date(2026, 0, 1 + k, h, m)),
						first + k,
						`${tz} day ${k} ${h}:${m}`,
					);
		});
});

test('keys are calendar dates and survive a round trip', () => {
	assert.equal(dayKey(20_803), '2026-12-16');
	assert.equal(dayKey(0), '1970-01-01');
	assert.equal(dayKey(21_243), '2028-02-29');
	assert.equal(parseDayKey('2026-12-16'), 20_803);
	for (const bad of [
		'2026-02-30',
		'2026-13-01',
		'26-12-16',
		'2026-12-16T00:00',
		'',
		'today',
	])
		assert.equal(parseDayKey(bad), null, bad);
	fc.assert(
		fc.property(
			fc.integer({ min: 0, max: 40_000 }),
			(d) => parseDayKey(dayKey(d)) === d,
		),
	);
});

test('the day number counts launch day as 1', () => {
	assert.equal(dayNumber(20_803, 20_792), 12);
	assert.equal(dayNumber(20_792, 20_792), 1);
	assert.equal(dayNumber(20_791, 20_792), 0);
});
