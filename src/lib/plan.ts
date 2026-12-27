import { addDays, clock, dayOf, longDay, MINUTE, relativeDay } from './dates';
import { dosesOn, doseText, visitReminderTime } from './schedule';
import type { Data, Dose, DoseRef } from './types';

export type PlannedAlert = {
  id: string;
  at: number;
  title: string;
  body: string;
  kind: 'dose' | 'visit' | 'refresh';
  /** The doses that the alert covers. */
  doses: DoseRef[];
  /** 0 for the first alert, then 1, 2 and so on each time it rings again. */
  ring: number;
};

/** How far ahead alerts are planned. The plan is renewed each time the app opens. */
export const HORIZON_DAYS = 30;
const NUDGE_AFTER = 30 * MINUTE;
const NUDGE_DAYS = 2;

/** A short fingerprint, so that an alert whose words changed is replaced. */
function hash(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}
const alert = (a: Omit<PlannedAlert, 'id'>): PlannedAlert => ({ ...a, id: `mr_${a.kind}_${a.at}_${hash(JSON.stringify([a.title, a.body, a.doses, a.ring]))}` });

function doseAlert(at: number, doses: Dose[], nudge: boolean, ring = 0): PlannedAlert {
  const one = doses.length === 1;
  const title = nudge ? (one ? `Did you take ${doses[0].name}?` : `Did you take your ${doses.length} medicines?`)
    : one ? 'Time for your medicine' : `Time for ${doses.length} medicines`;
  const body = nudge ? `Due at ${clock(doses[0].due)} and not marked yet.` : doses.map((d) => `${d.name}: ${doseText(d)}`).join('\n');
  return alert({ at, title, body, kind: 'dose', ring, doses: doses.map(({ date, key }) => ({ date, key })) });
}

/**
 * Every alert the phone should hold, soonest first, and never more than `limit`
 * (iPhones keep only 64). Medicines due together share one alert.
 * A dose alert rings `again` more times, a minute apart, for the next two days.
 */
export function planAlerts(data: Data, now: number, limit: number, again = 0): PlannedAlert[] {
  const today = dayOf(now), end = addDays(today, HORIZON_DAYS);
  const visits: PlannedAlert[] = [];
  for (const v of data.visits) {
    if (v.done) continue;
    for (const r of v.rem) {
      const at = visitReminderTime(v, r);
      if (at <= now) continue;
      const when = `${relativeDay(v.date, dayOf(at))}, ${clock(v.time)}`;
      visits.push(alert({ at, kind: 'visit', ring: 0, doses: [], title: `${v.kind === 'test' ? 'Test' : 'Appointment'}: ${v.name}`, body: [[when, v.place].filter(Boolean).join(' at '), v.note].filter(Boolean).join('\n') }));
    }
  }
  visits.sort((a, b) => a.at - b.at);

  const main = new Map<number, Dose[]>(), nudges = new Map<number, Dose[]>(), soon = new Map<number, Dose[]>();
  const add = (map: Map<number, Dose[]>, at: number, d: Dose) => { if (at > now) map.set(at, [...(map.get(at) ?? []), d]); };
  // Yesterday is included for a dose just before midnight that was snoozed into today.
  for (let day = addDays(today, -1), i = -1; day < end; day = addDays(day, 1), i++) {
    for (const d of dosesOn(data, day, now)) {
      if (!d.remind || d.status === 'taken' || d.status === 'skipped') continue;
      const mark = data.log[day]?.[d.key];
      const at = mark?.s === 'snoozed' ? mark.at : d.due;
      add(main, at, d);
      if (i >= NUDGE_DAYS) continue;
      add(nudges, at + NUDGE_AFTER, d);
      // Kept by the time it was due, so that ringing goes on if the app is opened in between.
      if (at + again * MINUTE > now) soon.set(at, [...(soon.get(at) ?? []), d]);
    }
  }
  const build = (map: Map<number, Dose[]>, nudge: boolean) => [...map].sort((a, b) => a[0] - b[0]).map(([at, ds]) => doseAlert(at, ds, nudge));
  const doses = build(main, false);

  const rings = [...soon].sort((a, b) => a[0] - b[0])
    .flatMap(([at, ds]) => Array.from({ length: again }, (_, i) => doseAlert(at + (i + 1) * MINUTE, ds, false, i + 1)))
    .filter((a) => a.at > now);

  // Visits are few and matter most, then the follow-ups and repeats, then as many doses as still fit.
  const fixed = [...visits.slice(0, Math.floor(limit / 4)), ...build(nudges, true).slice(0, Math.floor(limit / 6)), ...rings.slice(0, Math.floor(limit / 3))];
  const room = Math.max(0, limit - fixed.length - 1);
  const kept = doses.slice(0, room);
  const out = [...fixed, ...kept];
  if (kept.length) {
    const last = kept[kept.length - 1].at;
    // One day before the plan runs out, ask for the app to be opened, which renews it.
    const at = Math.max(now + 5 * MINUTE, last - 24 * 60 * MINUTE + MINUTE);
    if (last - now > 24 * 60 * MINUTE)
      out.push(alert({ at, kind: 'refresh', ring: 0, doses: [], title: 'Open the app to keep your reminders on', body: `Your medicine reminders are planned until ${longDay(dayOf(last))}. Opening the app plans the next ones.` }));
  }
  return out.sort((a, b) => a.at - b.at);
}

export const isLoud = (data: Data) => data.loud !== false;
export const nextAlert = (data: Data, now: number) => planAlerts(data, now, 200).find((a) => a.kind !== 'refresh');
