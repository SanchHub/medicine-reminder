export type Unit = 'tablet' | 'capsule' | 'ml' | 'drop' | 'injection';
export type Food = 'after' | 'before' | 'any';
/** A calendar day in the phone's local time, YYYY-MM-DD. */
export type Day = string;
/** A wall-clock time in 24-hour form, HH:MM. */
export type Time = string;

export type Medicine = {
  id: string;
  name: string;
  amount: number;
  unit: Unit;
  food: Food;
  times: Time[];
  /** Weekdays it is taken on (0 = Sunday), or null for every day. */
  days: number[] | null;
  /** How many are left, or null when the supply is not tracked. */
  stock: number | null;
  remind: boolean;
  /** When each time was added. Doses due before that moment do not exist. */
  from: Record<Time, number>;
};

/** A dose as it was planned, copied so that later edits do not rewrite history. */
export type PlannedDose = Pick<Medicine, 'name' | 'amount' | 'unit' | 'food'> & { medId: string; time: Time };

export type Mark = {
  s: 'taken' | 'skipped' | 'snoozed';
  /** Taken: when. Snoozed: when to remind again. */
  at: number;
  /** How much was removed from the supply, so that clearing the mark can put it back. */
  used: number;
  dose: PlannedDose;
};

export type VisitReminder = 'day' | 'hours';
export type Visit = {
  id: string;
  kind: 'test' | 'appt';
  name: string;
  place: string;
  date: Day;
  time: Time;
  note: string;
  rem: VisitReminder[];
  done: boolean;
};

export type Data = {
  version: 1;
  meds: Medicine[];
  visits: Visit[];
  /** Marks by day, then by dose key (medicine id | time). */
  log: Record<Day, Record<string, Mark>>;
  /** What was planned on each finished day. */
  history: Record<Day, PlannedDose[]>;
  /** The first day not yet copied into history. */
  openDay: Day;
  /** Ring loudly, and again until the dose is marked. On unless turned off. */
  loud?: boolean;
};

export type Status = 'taken' | 'skipped' | 'snoozed' | 'due' | 'unmarked' | 'missed' | 'later';
export type Dose = PlannedDose & { key: string; date: Day; due: number; status: Status; at: number | null; remind: boolean };
export type DoseRef = { date: Day; key: string };
