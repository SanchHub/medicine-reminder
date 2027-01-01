import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('cloudflare:workers', () => ({ DurableObject: class { constructor(public ctx: unknown, public env: unknown) {} } }));
import { cleanEmail, cleanName } from '../server/account.mjs';
import online, { Account } from '../server/online.mjs';

const DAY = 86_400_000, ME = 'asha@example.com', SON = 'ravi@example.com';
let env: any, mails: any[], mailStatus: number, objects: Map<string, { account: any; store: Map<string, any>; alarm: number | null }>;

function object(id: string) {
  if (!objects.has(id)) {
    const store = new Map<string, any>(), o = { account: null as any, store, alarm: null as number | null };
    const storage = {
      get: async (k: string) => structuredClone(store.get(k)),
      put: async (k: any, v?: unknown) => { for (const [a, b] of typeof k === 'string' ? [[k, v]] : Object.entries(k)) store.set(a as string, structuredClone(b)); },
      delete: async (k: string | string[]) => { for (const a of [k].flat()) store.delete(a); },
      deleteAll: async () => store.clear(),
      getAlarm: async () => o.alarm, setAlarm: async (t: number) => { o.alarm = t; }, deleteAlarm: async () => { o.alarm = null; },
    };
    o.account = new (Account as any)({ storage }, env);
    objects.set(id, o);
  }
  return objects.get(id)!;
}
/** Moves the clock, and sets off the alarms on the way. */
async function pass(ms: number) {
  const end = Date.now() + ms;
  for (;;) {
    const next = [...objects.values()].filter((o) => o.alarm !== null && o.alarm <= end).sort((a, b) => a.alarm! - b.alarm!)[0];
    if (!next) break;
    vi.setSystemTime(Math.max(next.alarm!, Date.now())); next.alarm = null;
    await next.account.alarm();
  }
  vi.setSystemTime(end);
}
const call = async (action: string, body: object = {}, token?: string) => {
  const text = JSON.stringify(body);
  const res = await online.fetch(new Request(`https://server.test/account/${action}`, { method: 'POST', headers: { 'Content-Length': String(text.length), 'CF-Connecting-IP': '1.1.1.1', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: text }), env);
  return { status: res.status, ...(await res.json() as any) };
};
const code = () => /(\d{6}) is your/.exec(mails.at(-1).subject)![1];
const signIn = async () => { await call('code', { email: ME }); return (await call('login', { email: ME, code: code() })).token as string; };
const watch = (inDays: number, run = 'a') => ({ at: Date.now() + inDays * DAY, run, days: ['2026-12-29', '2026-12-30', '2026-12-31'] });
const details = (over = {}) => ({ name: 'Asha', relative: { name: 'Ravi', relation: 'Son', email: SON }, on: true, watch: watch(3), ...over });
const alerts = () => mails.filter((m) => m.subject.includes('no medicine ticked'));

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-29T03:00:00Z'), toFake: ['Date'] });
  vi.spyOn(console, 'error').mockImplementation(() => {});
  mails = []; mailStatus = 201; objects = new Map();
  vi.stubGlobal('fetch', vi.fn(async (_url: string, init: any) => { if (mailStatus === 201) mails.push(JSON.parse(init.body)); return Response.json({ code: 'x' }, { status: mailStatus }); }));
  env = { PAGE: 'https://page.test', MAILS_PER_DAY: 50, MAILS_PER_VISITOR: 40, BREVO_API_KEY: 'key', MAIL_FROM: 'from@example.com', COUNTER: { getByName: () => ({ take: async () => null }) }, ACCOUNT: { getByName: (id: string) => object(id).account } };
});
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

it('emails the patient, with a copy to the relative, once for each run of missed days', async () => {
  const token = await signIn();
  expect(await call('save', details(), token)).toMatchObject({ status: 200, sentAt: null, stopped: false });
  await pass(3 * DAY - 1000);
  expect(alerts()).toHaveLength(0);
  await pass(2000);
  expect(alerts()).toHaveLength(1);
  expect(alerts()[0]).toMatchObject({ to: [{ email: ME, name: 'Asha' }], cc: [{ email: SON, name: 'Ravi' }], sender: { email: 'from@example.com' } });
  expect(alerts()[0].htmlContent).toContain('<li>Tuesday, December 29</li>');
  expect((await call('sync', { watch: watch(0) }, token)).sentAt).toBeGreaterThan(0);
  await pass(10 * DAY);
  expect(alerts()).toHaveLength(1);
  await call('sync', { watch: watch(3, 'b') }, token);
  await pass(4 * DAY);
  expect(alerts()).toHaveLength(2);
});
it('waits longer after each tick', async () => {
  const token = await signIn();
  await call('save', details(), token);
  await pass(2 * DAY);
  await call('sync', { watch: watch(3, 'b') }, token);
  await pass(2 * DAY);
  expect(alerts()).toHaveLength(0);
});
it('tries again when the email service fails', async () => {
  const token = await signIn();
  await call('save', details(), token);
  mailStatus = 500;
  await pass(3 * DAY + 1000);
  mailStatus = 201;
  await pass(3_600_000);
  expect(alerts()).toHaveLength(1);
});
it('does not send two alerts close together, whatever the app asks', async () => {
  const token = await signIn();
  await call('save', details({ watch: watch(0) }), token);
  await pass(1000);
  await call('sync', { watch: watch(0, 'b') }, token);
  await pass(DAY);
  expect(alerts()).toHaveLength(1);
});
it('sends nothing when turned off, signed out or deleted', async () => {
  for (const [action, body] of [['save', details({ on: false })], ['logout', {}], ['delete', {}]] as const) {
    const token = await signIn();
    await call('save', details(), token);
    expect((await call(action, body, token)).status).toBe(200);
    await pass(5 * DAY);
  }
  expect(alerts()).toHaveLength(0);
  expect([...objects.values()].every((o) => o.store.size === 0)).toBe(true);
});
it('lets the relative stop the copies, but not just by opening the link', async () => {
  const token = await signIn();
  await call('save', details(), token);
  await call('test', {}, token);
  expect(mails.at(-1)).toMatchObject({ subject: 'Test email from Sanotick', cc: [{ email: SON }] });
  const url = /href="([^"]+)"/.exec(mails.at(-1).htmlContent)![1];
  expect(url).not.toContain('example');
  await online.fetch(new Request(url), env);
  expect((await call('sync', { watch: watch(3) }, token)).stopped).toBe(false);
  expect((await online.fetch(new Request(url, { method: 'POST' }), env)).status).toBe(200);
  expect((await call('sync', { watch: watch(3) }, token)).stopped).toBe(true);
  await pass(4 * DAY);
  expect(alerts()[0]).toMatchObject({ to: [{ email: ME }] });
  expect(alerts()[0].cc).toBeUndefined();
  expect(alerts()[0].htmlContent).not.toContain('Ravi');
  expect((await online.fetch(new Request(url.replace(/.$/, (c) => (c === '0' ? '1' : '0')), { method: 'POST' }), env)).status).toBe(404);
});
it('takes a code once, for 10 minutes, and stops guessing', async () => {
  await call('code', { email: ME });
  const good = code(), wrong = good === '000000' ? '000001' : '000000';
  expect((await call('code', { email: ME })).error).toBe('wait');
  for (let i = 0; i < 5; i++) expect((await call('login', { email: ME, code: wrong })).error).toBe('code');
  expect((await call('login', { email: ME, code: good })).error).toBe('expired');
  await pass(61_000);
  await call('code', { email: ME });
  await pass(601_000);
  expect((await call('login', { email: ME, code: code() })).error).toBe('expired');
  await call('code', { email: ME });
  expect((await call('login', { email: ME, code: code() })).status).toBe(200);
  expect((await call('login', { email: ME, code: code() })).error).toBe('expired');
});
it('keeps one phone signed in, and refuses everyone else', async () => {
  const old = await signIn();
  await call('save', details(), old);
  await pass(61_000);
  const token = await signIn();
  expect(await call('sync', { watch: null }, old)).toMatchObject({ status: 401, error: 'signin' });
  expect((await call('sync', { watch: watch(3) }, token)).profile).toMatchObject({ name: 'Asha', on: false });
  expect((await call('save', details())).status).toBe(401);
  expect((await call('save', details(), token.replace(/.$/, (c) => (c === '0' ? '1' : '0')))).status).toBe(401);
});
it('forgets an address that never signed in', async () => {
  await call('code', { email: ME });
  await pass(DAY + 1000);
  expect([...objects.values()][0].store.size).toBe(0);
});
it('says when emails are not set up', async () => {
  delete env.BREVO_API_KEY;
  expect(await call('code', { email: ME })).toMatchObject({ status: 503, error: 'setup' });
});
it('takes names in any script, but no links or markup', () => {
  for (const ok of ['Dr. Mehta', "O'Brien", 'सुनीता देवी', 'Anne-Marie', 'R. K. Paul']) expect(cleanName(ok)).toBe(ok);
  for (const no of ['', 'evil.com', 'https://x', '<b>', 'a@b', 'x'.repeat(41), 7]) expect(cleanName(no)).toBeNull();
  expect(cleanEmail(' Asha@Example.com ')).toBe(ME);
  for (const no of ['a@b', 'a b@c.com', 'a@b.com,c@d.com', 'a@b.com\nx', null]) expect(cleanEmail(no)).toBeNull();
});
