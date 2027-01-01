import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { watchFor, type Watch } from './lib/missed';
import { useStore } from './store';

const KEY = 'medicine-reminder/account';
/** server/account.mjs. The address is not a secret. */
const SERVER = process.env.EXPO_PUBLIC_ACCOUNT_URL || 'https://sanotick-scan.sanchayan-paul301.workers.dev';
const TIMEOUT = 20_000, RETRY = 60_000;

export type Relative = { name: string; relation: string; email: string };
export type Profile = { name: string; relative: Relative; on: boolean };
type State = { profile: Profile | null; sentAt: number | null; /** The relative asked to get no more emails. */ stopped: boolean };
type Saved = State & { email: string; token: string; /** When the emails were turned on, on this phone. */ since: number };

const PROBLEM = {
  signin: 'You are signed out, because you signed in on another phone or browser. Sign in again to get the emails here.',
  code: 'That code is not right. Check the newest email from Sanotick.',
  expired: 'This code no longer works. Ask for a new one.',
  details: 'Check what you typed. Names can have letters, numbers and spaces.',
  wait: 'A code was just sent. Wait a minute before you ask for another.',
  limit: 'That is the most for today. Try again tomorrow.',
  setup: 'Emails are not set up yet on the Sanotick server.',
  mail: 'The email could not be sent. Try again later.',
  failed: 'That did not work. Try again.',
  offline: 'Sanotick could not be reached. Check your internet connection and try again.',
};
/** An error whose message can be shown to the person. */
export class AccountProblem extends Error {
  constructor(public code: keyof typeof PROBLEM) { super(PROBLEM[code]); }
}

async function call<A>(action: string, body: object, token?: string): Promise<A> {
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), TIMEOUT);
  let answer: (A & { error?: string }) | null;
  try {
    const res = await fetch(`${SERVER}/account/${action}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body), signal: stop.signal });
    answer = await res.json().catch(() => null);
  } catch { throw new AccountProblem('offline'); } finally { clearTimeout(timer); }
  if (!answer || answer.error) throw new AccountProblem(answer?.error && answer.error in PROBLEM ? (answer.error as keyof typeof PROBLEM) : 'failed');
  return answer;
}

type Account = {
  /** Undefined while it loads. */
  account: Saved | null | undefined;
  watch: Watch | null;
  /** Why the server does not know about the latest ticks. */
  behind: string | null;
  askCode: (email: string) => Promise<void>;
  signIn: (email: string, code: string) => Promise<void>;
  save: (p: Profile) => Promise<void>;
  sendTest: () => Promise<void>;
  signOut: () => Promise<void>;
  remove: () => Promise<void>;
};
const Context = createContext<Account | null>(null);
export const useAccount = () => useContext(Context)!;

/** Must be inside StoreProvider. Tells the server about each tick, so that it knows when to send the email. */
export function AccountProvider({ children }: { children: ReactNode }) {
  const { data, now } = useStore();
  const [account, setAccount] = useState<Saved | null | undefined>();
  const [behind, setBehind] = useState<string | null>(null);
  const current = useRef<Saved | null>(null);
  /** What the server was last told, and when that was last tried. */
  const told = useRef<string | null>(null), tried = useRef(0), busy = useRef(false);

  const keep = useCallback((a: Saved | null) => {
    current.current = a;
    setAccount(a);
    (a ? AsyncStorage.setItem(KEY, JSON.stringify(a)) : AsyncStorage.removeItem(KEY)).catch(() => {});
  }, []);
  useEffect(() => { AsyncStorage.getItem(KEY).then((raw) => keep(raw ? JSON.parse(raw) : null)).catch(() => keep(null)); }, [keep]);

  const signedIn = useCallback(async <A,>(action: string, body: object = {}): Promise<A> => {
    const token = current.current?.token;
    try { return await call<A>(action, body, token); }
    catch (e) {
      if (e instanceof AccountProblem && e.code === 'signin' && current.current?.token === token) keep(null);
      throw e;
    }
  }, [keep]);
  /** Takes in an answer, unless the person signed out or changed something while it was on its way. */
  const learn = useCallback((was: Saved, s: State, more: Partial<Saved> = {}) => {
    if (current.current === was) keep({ ...was, profile: s.profile, sentAt: s.sentAt, stopped: s.stopped, ...more });
  }, [keep]);

  const on = !!account?.profile?.on, since = account?.since ?? 0;
  const watch = useMemo(() => (on ? watchFor(data, since, now) : null), [on, since, data, now]);
  // Once the moment has passed, ask again, to learn whether the email went out.
  const late = !!watch && watch.at <= now;
  const news = on ? JSON.stringify([watch, late]) : null;
  useEffect(() => {
    // `now` moves every 15 seconds, which also tries again after a failure.
    if (news === null || news === told.current || busy.current || Date.now() - tried.current < (behind ? RETRY : 0)) return;
    const t = setTimeout(async () => {
      const was = current.current;
      if (!was || busy.current) return;
      busy.current = true;
      tried.current = Date.now();
      try {
        const s = await signedIn<State>('sync', { watch: JSON.parse(news)[0] });
        told.current = news;
        setBehind(null);
        learn(was, s);
      } catch (e) { setBehind((e as Error).message); } finally { busy.current = false; }
    }, 1000);
    return () => clearTimeout(t);
  }, [news, now, behind, signedIn, learn]);

  const value = useMemo<Account>(() => ({
    account, watch, behind,
    askCode: async (email) => { await call('code', { email }); },
    signIn: async (email, code) => {
      const s = await call<State & { token: string }>('login', { email, code });
      told.current = null;
      setBehind(null);
      keep({ email: email.trim().toLowerCase(), token: s.token, since: 0, profile: s.profile, sentAt: s.sentAt, stopped: s.stopped });
    },
    save: async (p) => {
      const was = current.current!, since = was.profile?.on && p.on ? was.since : Date.now();
      const w = p.on ? watchFor(data, since, Date.now()) : null;
      const s = await signedIn<State>('save', { ...p, watch: w });
      told.current = p.on ? JSON.stringify([w, false]) : null;
      setBehind(null);
      // A sync may have answered meanwhile. What was just saved wins.
      if (current.current?.token === was.token) learn(current.current, s, { since });
    },
    sendTest: async () => { const was = current.current!; learn(was, await signedIn<State>('test')); },
    signOut: async () => { await signedIn('logout'); keep(null); },
    remove: async () => { await signedIn('delete'); keep(null); },
  }), [account, watch, behind, data, keep, learn, signedIn]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
