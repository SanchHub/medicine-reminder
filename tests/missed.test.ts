import { expect, it } from 'vitest';
import { addDays, toDate } from '../src/lib/dates';
import { watchFor } from '../src/lib/missed';
import { closeDays, emptyData, findDose, markDose, saveMedicine } from '../src/lib/schedule';
import type { Data } from '../src/lib/types';

const DAY = '2026-12-26'; // a Saturday
const at = (t: string, n = 0) => toDate(addDays(DAY, n), t).getTime();
const med = (over = {}) => ({ id: 'met', name: 'Metformin', amount: 1, unit: 'tablet' as const, food: 'any' as const, times: ['08:00', '20:00'], days: null as number[] | null, stock: null, remind: true, ...over });
const start = (over = {}) => saveMedicine(emptyData(at('07:00')), med(over), at('07:00'));
const mark = (d: Data, n: number, s: 'taken' | 'skipped' | 'snoozed', time = '08:00') => markDose(d, findDose(d, { date: addDays(DAY, n), key: `met|${time}` }, at('21:00', n))!, { s, at: at('21:00', n) });
const days = (...n: number[]) => n.map((x) => addDays(DAY, x));

it('sends the morning after three days without a tick', () => {
  expect(watchFor(start(), at('07:00'), at('07:00'))).toMatchObject({ at: at('09:00', 3), days: days(0, 1, 2) });
});
it('starts again after any tick, and has a new run', () => {
  const d = start(), a = watchFor(d, at('07:00'), at('07:00'))!, b = watchFor(mark(d, 1, 'taken', '20:00'), at('07:00'), at('21:00', 1))!;
  expect(b).toMatchObject({ at: at('09:00', 5), days: days(2, 3, 4) });
  expect(b.run).not.toBe(a.run);
});
it('does not take a skipped or snoozed dose for a tick', () => {
  const d = mark(mark(start(), 0, 'skipped'), 1, 'snoozed');
  expect(watchFor(d, at('07:00'), at('21:00', 1))!.days).toEqual(days(0, 1, 2));
});
it('leaves out days without medicines', () => {
  expect(watchFor(start({ days: [1, 3] }), at('07:00'), at('07:00'))!.days).toEqual(days(2, 4, 9));
});
it('counts only doses due after the emails were turned on', () => {
  expect(watchFor(start(), at('21:00'), at('21:00'))!.days).toEqual(days(1, 2, 3));
  expect(watchFor(start(), at('12:00'), at('12:00'))!.days).toEqual(days(0, 1, 2));
});
it('keeps the same answer as the days pass, and when a medicine is removed after that', () => {
  const d = start(), first = watchFor(d, at('07:00'), at('07:00'));
  const later = closeDays(d, at('10:00', 4));
  expect(watchFor(later, at('07:00'), at('10:00', 4))).toEqual(first);
  expect(watchFor({ ...later, meds: [] }, at('07:00'), at('10:00', 4))).toEqual(first);
});
it('has nothing to wait for without medicines', () => {
  expect(watchFor(emptyData(at('07:00')), at('07:00'), at('07:00'))).toBeNull();
});
