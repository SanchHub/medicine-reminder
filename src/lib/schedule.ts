import { addDays, dayOf, MINUTE, toDate, weekday } from './dates';
import type { Data, Day, Dose, DoseRef, Food, Mark, Medicine, PlannedDose, Status, Time, Unit, Visit } from './types';

/** How long a dose counts as "due now" before the app asks whether it was taken. */
export const DUE_WINDOW = 60 * MINUTE;
export const SNOOZE = 10 * MINUTE;

export const emptyData = (now: number): Data => ({ version: 1, meds: [], visits: [], log: {}, history: {}, openDay: dayOf(now) });
export const doseKey = (d: { medId: string; time: Time }) => `${d.medId}|${d.time}`;

const plan = (m: Medicine, time: Time): PlannedDose => ({ medId: m.id, name: m.name, amount: m.amount, unit: m.unit, food: m.food, time });
const settled = (r: Mark | undefined) => r?.s === 'taken' || r?.s === 'skipped';

/** What is planned on a day, by today's settings, plus anything already taken or skipped that day. */
function planned(data: Data, day: Day): PlannedDose[] {
  const out: PlannedDose[] = [];
  for (const m of data.meds) {
    if (m.days && !m.days.includes(weekday(day))) continue;
    for (const t of m.times) if (toDate(day, t).getTime() >= (m.from[t] ?? 0)) out.push(plan(m, t));
  }
  const marks = data.log[day] ?? {};
  const seen = new Set(out.map(doseKey));
  for (const [key, r] of Object.entries(marks)) if (settled(r) && !seen.has(key)) out.push(r.dose);
  // A dose that is already marked keeps the details it was marked with.
  return out.map((d) => (settled(marks[doseKey(d)]) ? marks[doseKey(d)].dose : d));
}

/** Copy every finished day into history, so that later edits cannot change what happened. */
export function closeDays(data: Data, now: number): Data {
  const today = dayOf(now);
  if (data.openDay === today) return data;
  const history = { ...data.history };
  if (data.openDay > today) {
    // The phone's clock was ahead and has been corrected.
    for (const d of Object.keys(history)) if (d >= today) delete history[d];
  } else {
    for (let d = data.openDay; d < today; d = addDays(d, 1)) history[d] = planned(data, d);
  }
  return { ...data, history, openDay: today };
}

function statusOf(r: Mark | undefined, due: number, now: number, past: boolean): Status {
  if (r?.s === 'taken' || r?.s === 'skipped') return r.s;
  if (past) return 'missed';
  const at = r?.s === 'snoozed' ? r.at : due;
  if (at > now) return r ? 'snoozed' : 'later';
  return now - at <= DUE_WINDOW ? 'due' : 'unmarked';
}

export function dosesOn(data: Data, day: Day, now: number): Dose[] {
  const past = day < dayOf(now);
  const list = data.history[day] ?? planned(data, day);
  return list
    .map((d) => {
      const key = doseKey(d), r = data.log[day]?.[key], due = toDate(day, d.time).getTime();
      const remind = data.meds.find((m) => m.id === d.medId)?.remind ?? false;
      return { ...d, key, date: day, due, status: statusOf(r, due, now, past), at: r?.at ?? null, remind };
    })
    .sort((a, b) => a.due - b.due);
}
export const findDose = (data: Data, ref: DoseRef, now: number) => dosesOn(data, ref.date, now).find((d) => d.key === ref.key);

/** Set or clear the mark on a dose, and keep the supply in step. */
export function markDose(data: Data, dose: Dose, next: { s: Mark['s']; at: number } | null): Data {
  const before = data.log[dose.date]?.[dose.key];
  let used = 0;
  const meds = data.meds.map((m) => {
    if (m.id !== dose.medId || m.stock === null) return m;
    const stock = m.stock + (before?.used ?? 0);
    used = next?.s === 'taken' ? Math.min(stock, dose.amount) : 0;
    return { ...m, stock: stock - used };
  });
  const marks = { ...data.log[dose.date] };
  const { medId, name, amount, unit, food, time } = dose;
  if (next) marks[dose.key] = { ...next, used, dose: { medId, name, amount, unit, food, time } };
  else delete marks[dose.key];
  return { ...data, meds, log: { ...data.log, [dose.date]: marks } };
}

/**
 * Save a new or changed medicine. A time moved after today's dose was already marked
 * starts tomorrow, so that the app never asks for the same dose twice.
 */
export function saveMedicine(data: Data, med: Omit<Medicine, 'from'>, now: number): Data {
  const old = data.meds.find((m) => m.id === med.id);
  const today = dayOf(now), times = [...new Set(med.times)].sort();
  const marks = data.log[today] ?? {};
  const moved = (old?.times ?? []).filter((t) => !times.includes(t));
  const from: Medicine['from'] = {};
  times.filter((t) => !old?.times.includes(t)).forEach((t, i) => {
    const was = moved[i] && marks[doseKey({ medId: med.id, time: moved[i] })];
    from[t] = was && settled(was) ? toDate(addDays(today, 1)).getTime() : now;
  });
  for (const t of times) if (old?.times.includes(t)) from[t] = old.from[t] ?? 0;
  const next: Medicine = { ...med, times, from };
  return { ...data, meds: old ? data.meds.map((m) => (m.id === med.id ? next : m)) : [...data.meds, next] };
}

export const visitTime = (v: Visit) => toDate(v.date, v.time).getTime();
export const byTime = (a: Visit, b: Visit) => visitTime(a) - visitTime(b);
export const visitReminderTime = (v: Visit, r: Visit['rem'][number]) =>
  r === 'day' ? toDate(addDays(v.date, -1), v.time).getTime() : visitTime(v) - 120 * MINUTE;

export const quantity = (n: number, u: Unit) => (u === 'ml' ? `${n} ml` : `${n} ${u}${n === 1 ? '' : 's'}`);
const FOOD: Record<Food, string> = { after: 'after food', before: 'before food', any: '' };
export const doseText = (d: Pick<PlannedDose, 'amount' | 'unit' | 'food'>) => [quantity(d.amount, d.unit), FOOD[d.food]].filter(Boolean).join(', ');

/** Whole days the supply lasts, or null when it is not tracked. */
export function daysLeft(m: Medicine): number | null {
  if (m.stock === null) return null;
  return Math.floor(m.stock / (m.times.length * m.amount * (m.days ? m.days.length / 7 : 1)));
}
