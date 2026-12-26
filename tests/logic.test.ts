import { describe, expect, it } from 'vitest';
import { addDays, clock, toDate } from '../src/lib/dates';
import { planAlerts } from '../src/lib/plan';
import { closeDays, daysLeft, dosesOn, emptyData, findDose, markDose, saveMedicine, SNOOZE } from '../src/lib/schedule';
import type { Data, Visit } from '../src/lib/types';

const DAY = '2026-12-26';
const at = (t: string, day = DAY) => toDate(day, t).getTime();
const med = (over = {}) => ({ id: 'met', name: 'Metformin 500 mg', amount: 1, unit: 'tablet' as const, food: 'after' as const, times: ['08:00', '20:00'], days: null, stock: 10, remind: true, ...over });
const start = (...meds: ReturnType<typeof med>[]) => meds.reduce<Data>((d, m) => saveMedicine(d, m, at('07:00')), emptyData(at('07:00')));
const key = 'met|08:00';
const mark = (d: Data, now: number, m: Parameters<typeof markDose>[2], k = key, day = DAY) => markDose(d, findDose(d, { date: day, key: k }, now)!, m);
const visit = (over: Partial<Visit> = {}): Visit => ({ id: 'v', kind: 'test', name: 'Blood sugar', place: 'City Lab', date: '2026-12-28', time: '08:30', note: 'No food after 10 PM.', rem: ['day', 'hours'], done: false, ...over });

describe('doses', () => {
  it('moves from later to due to unmarked, and to missed the next day', () => {
    const d = start(med());
    const s = (now: number) => findDose(d, { date: DAY, key }, now)!.status;
    expect([s(at('07:59')), s(at('08:00')), s(at('09:00')), s(at('09:01'))]).toEqual(['later', 'due', 'due', 'unmarked']);
    expect(findDose(closeDays(d, at('00:01', '2026-12-27')), { date: DAY, key }, at('00:01', '2026-12-27'))!.status).toBe('missed');
  });
  it('does not invent doses from before a medicine was added', () => {
    const d = saveMedicine(emptyData(at('13:00')), med(), at('13:00'));
    expect(dosesOn(d, DAY, at('13:00')).map((x) => x.time)).toEqual(['20:00']);
    expect(dosesOn(d, addDays(DAY, -1), at('13:00'))).toEqual([]);
  });
  it('follows chosen weekdays', () => {
    const d = start(med({ days: [1] })); // 28 December 2026 is a Monday
    expect(dosesOn(d, DAY, at('07:00'))).toEqual([]);
    expect(dosesOn(d, '2026-12-28', at('07:00'))).toHaveLength(2);
  });
  it('comes due again after a snooze', () => {
    const d = mark(start(med()), at('08:05'), { s: 'snoozed', at: at('08:05') + SNOOZE });
    expect(findDose(d, { date: DAY, key }, at('08:10'))!.status).toBe('snoozed');
    expect(findDose(d, { date: DAY, key }, at('08:15'))!.status).toBe('due');
  });
});

describe('supply', () => {
  it('goes down once when taken and comes back when cleared', () => {
    const now = at('08:05'), taken = { s: 'taken' as const, at: now };
    let d = mark(start(med()), now, taken);
    d = mark(d, now, taken);
    expect(d.meds[0].stock).toBe(9);
    expect(mark(d, now, null).meds[0].stock).toBe(10);
    expect(mark(d, now, { s: 'skipped', at: now }).meds[0].stock).toBe(10);
  });
  it('never goes below zero, and restores only what was used', () => {
    const now = at('08:05');
    const d = mark(start(med({ amount: 2, stock: 1 })), now, { s: 'taken', at: now });
    expect(d.meds[0].stock).toBe(0);
    expect(mark(d, now, null).meds[0].stock).toBe(1);
  });
  it('counts the days left', () => expect(daysLeft(start(med()).meds[0])).toBe(5));
});

describe('history', () => {
  const tomorrow = '2026-12-27';
  it('is not changed by later edits or by removing the medicine', () => {
    let d = mark(start(med()), at('08:05'), { s: 'taken', at: at('08:05') });
    d = closeDays(d, at('09:00', tomorrow));
    d = saveMedicine(d, med({ name: 'Renamed', times: ['10:00'] }), at('09:00', tomorrow));
    d = { ...d, meds: [] };
    const past = dosesOn(d, DAY, at('09:00', tomorrow));
    expect(past.map((x) => [x.name, x.time, x.status])).toEqual([['Metformin 500 mg', '08:00', 'taken'], ['Metformin 500 mg', '20:00', 'missed']]);
  });
  it('fills in every day the app was not opened', () => {
    const d = closeDays(start(med()), at('09:00', '2026-12-30'));
    expect(Object.keys(d.history)).toEqual([DAY, tomorrow, '2026-12-28', '2026-12-29']);
  });
  it('recovers when the phone clock is set back', () => {
    const d = closeDays(closeDays(start(med()), at('09:00', '2026-12-30')), at('09:00'));
    expect(d.history).toEqual({});
    expect(dosesOn(d, DAY, at('09:00'))).toHaveLength(2);
  });
  it('does not ask twice when a dose already taken today is moved to a later time', () => {
    let d = mark(start(med({ times: ['08:00'] })), at('08:05'), { s: 'taken', at: at('08:05') });
    d = saveMedicine(d, med({ times: ['09:00'] }), at('08:30'));
    expect(dosesOn(d, DAY, at('08:30')).map((x) => [x.time, x.status])).toEqual([['08:00', 'taken']]);
    expect(dosesOn(d, tomorrow, at('08:30')).map((x) => x.time)).toEqual(['09:00']);
  });
});

describe('alerts', () => {
  const now = at('07:00');
  it('groups medicines due together and names them', () => {
    const a = planAlerts(start(med(), med({ id: 'aml', name: 'Amlodipine 5 mg', times: ['08:00'], food: 'any' })), now, 200)[0];
    expect([a.at, a.title, a.doses.length]).toEqual([at('08:00'), 'Time for 2 medicines', 2]);
    expect(a.body).toBe('Metformin 500 mg: 1 tablet, after food\nAmlodipine 5 mg: 1 tablet');
  });
  it('stops alerts and the follow-up for a dose once it is marked', () => {
    const before = planAlerts(start(med()), now, 200).filter((a) => a.doses.some((r) => r.date === DAY && r.key === key));
    expect(before.map((a) => clock(a.at))).toEqual(['8:00 AM', '8:30 AM']);
    const d = mark(start(med()), now, { s: 'taken', at: now });
    expect(planAlerts(d, now, 200).some((a) => a.doses.some((r) => r.date === DAY && r.key === key))).toBe(false);
  });
  it('moves the alert when snoozed, also past midnight', () => {
    const late = at('23:55');
    const d0 = start(med({ times: ['23:50'] }));
    const d = mark(d0, late, { s: 'snoozed', at: late + SNOOZE }, 'met|23:50');
    expect(planAlerts(d, late, 200)[0].at).toBe(at('00:05', '2026-12-27'));
    const after = at('00:01', '2026-12-27');
    expect(planAlerts(closeDays(d, after), after, 200)[0].at).toBe(at('00:05', '2026-12-27'));
  });
  it('is silent when reminders are off', () => expect(planAlerts(start(med({ remind: false })), now, 200)).toEqual([]));
  it('reminds a day and two hours before a visit, and not once it is done', () => {
    const d = { ...emptyData(now), visits: [visit()] };
    const a = planAlerts(d, now, 200);
    expect(a.map((x) => x.at)).toEqual([at('08:30', '2026-12-27'), at('06:30', '2026-12-28')]);
    expect(a[0].body).toBe('Tomorrow, 8:30 AM at City Lab\nNo food after 10 PM.');
    expect(a[1].body).toContain('Today, 8:30 AM');
    expect(planAlerts({ ...d, visits: [visit({ done: true })] }, now, 200)).toEqual([]);
  });
  it('stays within the iPhone limit, keeps the soonest, and asks to be reopened before it runs out', () => {
    const d = { ...start(med({ times: ['06:00', '08:00', '12:00', '16:00', '20:00', '22:00'] })), visits: [visit()] };
    const a = planAlerts(d, now, 60);
    expect(a.length).toBeLessThanOrEqual(60);
    expect(a.filter((x) => x.kind === 'visit')).toHaveLength(2);
    expect(a[0].at).toBe(at('08:00'));
    const refresh = a.find((x) => x.kind === 'refresh')!, last = a[a.length - 1];
    expect(refresh.at).toBeLessThan(last.at);
    expect(new Set(a.map((x) => x.id)).size).toBe(a.length);
    expect(a.every((x) => x.at > now)).toBe(true);
  });
  it('still fits when every dose rings five times, and keeps ringing if opened in between', () => {
    const d = { ...start(med({ times: ['06:00', '08:00', '12:00', '16:00', '20:00', '22:00'] })), visits: [visit()] };
    const a = planAlerts(d, now, 60, 4);
    expect(a.length).toBeLessThanOrEqual(60);
    expect(new Set(a.filter((x) => x.kind === 'dose' && x.ring === 0).map((x) => x.at)).size).toBeGreaterThan(18);
    expect(planAlerts(d, at('08:01') + 5000, 60, 4).filter((x) => x.ring && x.at < at('08:10')).map((x) => clock(x.at))).toEqual(['8:02 AM', '8:03 AM', '8:04 AM']);
  });
  it('keeps the same ids when nothing changed, so alerts are not rescheduled', () => {
    const d = start(med());
    const later = new Set(planAlerts(d, now + 60_000, 200).filter((a) => a.kind === 'dose').map((a) => a.id));
    expect(planAlerts(d, now, 200).filter((a) => a.kind === 'dose').every((a) => later.has(a.id))).toBe(true);
  });
});
