import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import * as notify from './lib/notify';
import { closeDays, dosesOn, emptyData, findDose, markDose, SNOOZE } from './lib/schedule';
import type { Data, Dose, DoseRef } from './lib/types';

const KEY = 'medicine-reminder/data', BACKUP = 'medicine-reminder/unreadable';
type Toast = { text: string; undo: Data | null };
type Store = {
  data: Data;
  now: number;
  permission: notify.Permission;
  toast: Toast | null;
  /** Doses to show on the reminder screen after an alert was tapped. */
  ringing: DoseRef[] | null;
  /** Set when saving or scheduling failed. */
  problem: string | null;
  change: (next: (d: Data) => Data, text?: string) => void;
  undo: () => void;
  take: (doses: Dose[], at?: number) => void;
  snooze: (doses: Dose[]) => void;
  skip: (doses: Dose[]) => void;
  clearMark: (dose: Dose) => void;
  dosesOn: (day: string) => Dose[];
  stopRinging: () => void;
  askPermission: () => Promise<void>;
  askExact: () => Promise<void>;
};
const Context = createContext<Store | null>(null);
export const useStore = () => useContext(Context)!;

async function load(): Promise<Data> {
  const raw = await AsyncStorage.getItem(KEY);
  if (!raw) return emptyData(Date.now());
  try {
    const d = JSON.parse(raw) as Data;
    if (d.version === 1 && Array.isArray(d.meds) && Array.isArray(d.visits) && d.log && d.history && d.openDay) return d;
  } catch {}
  // Keep what could not be read, rather than overwrite it.
  await AsyncStorage.setItem(BACKUP, raw);
  return emptyData(Date.now());
}
const names = (doses: Dose[]) => (doses.length === 1 ? doses[0].name : `${doses.length} medicines`);

export function StoreProvider({ children, fallback }: { children: ReactNode; fallback: (problem: string | null) => ReactNode }) {
  const [data, setData] = useState<Data | null>(null);
  const [now, setNow] = useState(Date.now);
  const [permission, setPermission] = useState<notify.Permission>({ alerts: 'on', exact: true });
  const [toast, setToast] = useState<Toast | null>(null);
  const [ringing, setRinging] = useState<DoseRef[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const current = useRef<Data | null>(null);

  const commit = useCallback((d: Data) => {
    current.current = d;
    setData(d);
    AsyncStorage.setItem(KEY, JSON.stringify(d)).catch(() => setProblem('Your last change could not be saved. Check that your phone has free space.'));
  }, []);

  const change = useCallback((next: (d: Data) => Data, text?: string) => {
    const before = closeDays(current.current!, Date.now());
    commit(next(before));
    setNow(Date.now());
    setToast(text ? { text, undo: before } : null);
  }, [commit]);

  const setMarks = useCallback((doses: Dose[], mark: { s: 'taken' | 'skipped' | 'snoozed'; at: number }, text: string) => {
    if (doses.length) change((d) => doses.reduce((x, dose) => markDose(x, dose, mark), d), text);
  }, [change]);
  const take = useCallback((ds: Dose[], at = Date.now()) => setMarks(ds, { s: 'taken', at }, `${names(ds)} marked as taken`), [setMarks]);
  const skip = useCallback((ds: Dose[]) => setMarks(ds, { s: 'skipped', at: Date.now() }, `${names(ds)} skipped`), [setMarks]);
  const snooze = useCallback((ds: Dose[]) => setMarks(ds, { s: 'snoozed', at: Date.now() + SNOOZE }, 'We will remind you in 10 minutes'), [setMarks]);

  // Load once, then keep the clock moving and close finished days.
  useEffect(() => {
    let live = true;
    const refresh = async () => {
      setNow(Date.now());
      const d = current.current;
      if (d) { const next = closeDays(d, Date.now()); if (next !== d) commit(next); }
      const p = await notify.getPermission();
      if (live) setPermission((was) => (was.alerts === p.alerts && was.exact === p.exact ? was : p));
    };
    (async () => {
      const d = await load();
      await notify.setUp().catch(() => {});
      if (!live) return;
      commit(closeDays(d, Date.now()));
      await refresh();
    })().catch(() => live && setProblem('The app could not read your saved medicines. Close it and open it again.'));
    const timer = setInterval(() => { setNow(Date.now()); const d = current.current; if (d) { const next = closeDays(d, Date.now()); if (next !== d) commit(next); } }, 15_000);
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') refresh().catch(() => {}); });
    return () => { live = false; clearInterval(timer); sub.remove(); };
  }, [commit]);

  // Handle taps on alerts once the saved data is there.
  const ready = data !== null;
  useEffect(() => {
    if (!ready) return;
    return notify.onTap((tap) => {
      const t = Date.now(), d = closeDays(current.current!, t);
      const found = tap.doses.map((r) => findDose(d, r, t)).filter((x): x is Dose => !!x);
      const open = found.filter((x) => x.status !== 'taken' && x.status !== 'skipped');
      if (tap.text) setToast({ text: tap.text, undo: null });
      if (tap.action === 'taken') take(open);
      else if (tap.action === 'later') snooze(open);
      else if (open.length) { setNow(t); setRinging(open.map(({ date, key }) => ({ date, key }))); }
    });
  }, [ready, take, snooze]);

  // Alerts follow the data. Opening the app also renews the plan.
  const hour = Math.floor(now / 3_600_000);
  useEffect(() => {
    if (!data || permission.alerts !== 'on') return;
    const t = setTimeout(() => {
      notify.syncAlerts(data, permission.exact).then(
        () => setProblem((p) => (p?.startsWith('Reminders') ? null : p)),
        () => setProblem('Reminders could not be set. Close the app and open it again.'),
      );
    }, 300);
    return () => clearTimeout(t);
  }, [data, permission, hour]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 7000);
    return () => clearTimeout(t);
  }, [toast]);

  const store = useMemo<Store | null>(() => data && {
    data, now, permission, toast, ringing, problem, change, take, skip, snooze,
    undo: () => { if (toast?.undo) commit(toast.undo); setToast(null); },
    clearMark: (dose) => change((d) => markDose(d, dose, null), 'Mark removed'),
    dosesOn: (day) => dosesOn(data, day, now),
    stopRinging: () => { notify.silence(); setRinging(null); },
    askPermission: async () => setPermission(await notify.askPermission()),
    askExact: async () => { await notify.askExact(); setPermission(await notify.getPermission()); },
  }, [data, now, permission, toast, ringing, problem, change, take, skip, snooze, commit]);

  return store ? <Context.Provider value={store}>{children}</Context.Provider> : <>{fallback(problem)}</>;
}
