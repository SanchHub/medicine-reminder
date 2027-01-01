import { addDays, dayOf, toDate } from './dates';
import { dosesOn } from './schedule';
import type { Data, Day } from './types';

export const MISSED_DAYS = 3;
/** The email goes out the morning after the last missed day, not in the night. */
export const SEND_AT = '09:00';
const LOOK_AHEAD = 90;

export type Watch = { /** When to send the email if no tick comes first. */ at: number; /** The same until the next tick, so that one run of missed days gets one email. */ run: string; days: Day[] };

/**
 * When three days in a row will have passed without a tick. Only days with medicines count, and
 * only doses due after the emails were turned on. Skipping a dose is not a tick. Null if nothing is planned.
 */
export function watchFor(data: Data, since: number, now: number): Watch | null {
  const today = dayOf(now), start = dayOf(since);
  const ticked = Object.keys(data.log).filter((d) => d >= start && d <= today && Object.values(data.log[d]).some((m) => m.s === 'taken')).sort().pop();
  const days: Day[] = [];
  let day = ticked ? addDays(ticked, 1) : start;
  for (const end = addDays(today, LOOK_AHEAD); day <= end; day = addDays(day, 1)) {
    if (!dosesOn(data, day, now).some((d) => d.due >= since)) continue;
    days.push(day);
    if (days.length === MISSED_DAYS) return { at: toDate(addDays(day, 1), SEND_AT).getTime(), run: ticked ?? `from ${since}`, days };
  }
  return null;
}
