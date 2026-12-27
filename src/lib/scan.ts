import type { Food, Medicine, Time, Unit } from './types';

/** Usual clock times for the parts of the day a prescription names. The person can change them. */
const PART: Record<string, Time> = { morning: '08:00', afternoon: '13:00', evening: '18:00', night: '20:00' };
const UNITS: Unit[] = ['tablet', 'capsule', 'ml', 'drop', 'injection'];
const FOODS: Food[] = ['after', 'before', 'any'];
const UNSURE: Record<string, string> = { name: 'the name', unit: 'the type', amount: 'the amount', times: 'the times', food: 'the food advice', days: 'the days' };

/** A medicine read from paper. What the paper does not say stays empty: no amount, no times, or no days. */
export type ScannedMedicine = Omit<Medicine, 'from' | 'amount'> & { amount: number | null };
export type Draft = {
  med: ScannedMedicine;
  /** The line on the paper, to compare with. */
  written: string;
  notes: string[];
  /** The app has no such type of medicine, so it cannot be added. */
  unsupported: boolean;
};

/** What still has to be filled in before a scanned medicine can be saved. */
export function missing(m: ScannedMedicine): string[] {
  return [!m.name && 'the name', !(m.amount !== null && m.amount > 0) && 'how much to take', !m.times.length && 'the times', m.days?.length === 0 && 'the days'].filter((x): x is string => !!x);
}
export const isComplete = (m: ScannedMedicine): m is Omit<Medicine, 'from'> => !missing(m).length;

type Raw = Record<string, unknown>;
const isObject = (x: unknown): x is Raw => typeof x === 'object' && x !== null && !Array.isArray(x);
const text = (x: unknown) => (typeof x === 'string' ? x.trim() : '');
const items = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);
const same = (a: string, b: string) => a.toLowerCase().replace(/\s/g, '') === b.toLowerCase().replace(/\s/g, '');
export const joined = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

function toTime(when: unknown): Time | null {
  const t = text(when).toLowerCase();
  return PART[t] ?? (/^([01]\d|2[0-3]):[0-5]\d$/.test(t) ? t : null);
}

/**
 * Turn the AI's answer into medicines to check. The answer is not trusted: anything
 * that is not understood is left empty, so that the person has to fill it in.
 * Returns null if the photo was not a prescription.
 */
export function toDrafts(answer: unknown, existing: Pick<Medicine, 'name'>[], newId: () => string): Draft[] | null {
  if (!isObject(answer) || !Array.isArray(answer.medicines)) throw new Error('The answer has the wrong shape.');
  if (answer.is_prescription !== true) return null;
  return answer.medicines.filter(isObject).flatMap((m) => {
    const name = text(m.name), unit = UNITS.find((u) => u === m.unit), notes: string[] = [];
    const doses = items(m.doses).filter(isObject).map((d) => ({ time: toTime(d.when), amount: typeof d.amount === 'number' && d.amount > 0 ? d.amount : null }));
    // One time that was not understood means that the list of times is not complete.
    const timesKnown = doses.every((d) => d.time) && new Set(doses.map((d) => d.time)).size === doses.length;
    const weekdays = [...new Set(items(m.weekdays).filter((d): d is number => Number.isInteger(d) && (d as number) >= 0 && (d as number) <= 6))].sort();
    const days = m.repeat === 'daily' ? null : m.repeat === 'weekdays' ? (weekdays.length === 7 ? null : weekdays) : [];
    const base = { name, unit: unit ?? 'tablet', food: FOODS.find((f) => f === m.food) ?? 'any', days, stock: null, remind: true };

    const unsure = Object.keys(UNSURE).filter((k) => items(m.unsure).includes(k)).map((k) => UNSURE[k]);
    if (unsure.length) notes.push(`The AI was not sure about ${joined(unsure)}.`);
    if (m.as_needed === true) notes.push('The paper says to take this only when needed. Add it only if you want reminders at set times.');
    if (text(m.duration)) notes.push(`The paper says: ${text(m.duration)}. Reminders do not stop by themselves, so remove the medicine when the course ends.`);
    if (name && existing.some((x) => same(x.name, name))) notes.push('You already have a medicine with this name.');

    // The app keeps one amount for each medicine, so 1 in the morning and 2 at night become two entries.
    const amounts = timesKnown ? [...new Set(doses.map((d) => d.amount))] : [];
    if (amounts.length > 1) notes.push('The amount changes during the day, so this is listed once for each amount.');
    const groups = amounts.length ? amounts.map((amount) => ({ amount, times: doses.filter((d) => d.amount === amount).map((d) => d.time!).sort() })) : [{ amount: null, times: [] }];
    return groups.map((g) => ({ med: { ...base, ...g, id: newId() }, written: text(m.written), notes, unsupported: !unit }));
  });
}
