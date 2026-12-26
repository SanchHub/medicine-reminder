import type { Day, Time } from './types';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const MINUTE = 60_000;
const pad = (n: number) => String(n).padStart(2, '0');

export const toDay = (d: Date): Day => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const dayOf = (ms: number): Day => toDay(new Date(ms));
export const toTime = (d: Date): Time => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

/** The moment a wall-clock time falls on a day. Built from parts, so it is right across daylight saving. */
export function toDate(day: Day, time: Time = '00:00'): Date {
  const [y, m, d] = day.split('-').map(Number);
  const [h, min] = time.split(':').map(Number);
  return new Date(y, m - 1, d, h, min);
}
export function addDays(day: Day, n: number): Day {
  const d = toDate(day);
  return toDay(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n));
}
export const daysBetween = (a: Day, b: Day) => Math.round((toDate(b).getTime() - toDate(a).getTime()) / (24 * 60 * MINUTE));
export const weekday = (day: Day) => toDate(day).getDay();

export function clock(t: Time | number): string {
  const [h, m] = (typeof t === 'number' ? toTime(new Date(t)) : t).split(':').map(Number);
  return `${h % 12 || 12}:${pad(m)} ${h < 12 ? 'AM' : 'PM'}`;
}
export const shortWeekday = (i: number) => DAYS[i].slice(0, 3);
export const longDay = (day: Day) => { const d = toDate(day); return `${DAYS[d.getDay()]}, ${MONTHS[d.getMonth()]} ${d.getDate()}`; };
export const shortDay = (day: Day) => { const d = toDate(day); return `${DAYS[d.getDay()].slice(0, 3)}, ${MONTHS[d.getMonth()].slice(0, 3)} ${d.getDate()}`; };
export const monthYear = (day: Day) => { const d = toDate(day); return `${MONTHS[d.getMonth()]} ${d.getFullYear()}`; };
export function relativeDay(day: Day, today: Day): string {
  const n = daysBetween(today, day);
  return n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : n === -1 ? 'Yesterday' : shortDay(day);
}
