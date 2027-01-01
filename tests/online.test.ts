import { beforeEach, expect, it, vi } from 'vitest';

const claude = vi.hoisted(() => ({ read: vi.fn() }));
vi.mock('cloudflare:workers', () => ({ DurableObject: class { constructor(public ctx: unknown) {} } }));
vi.mock('../server/scan.mjs', async (real) => ({ ...(await real<object>()), readPrescription: claude.read }));
import online, { Counter } from '../server/online.mjs';

const JPEG = '/9j/4AAQSkZJRg==', PAGE = 'https://sanchhub.github.io';
let env: any, saved: Map<string, any>;
const post = async (who = '1.1.1.1', body: unknown = { image: JPEG }, origin = PAGE) => {
  const text = JSON.stringify(body);
  // A browser's Request does not let a page set Origin, so the scanner gets a plain stand-in.
  const headers = new Map(Object.entries({ Origin: origin, 'Content-Length': String(text.length), 'CF-Connecting-IP': who }));
  const res = await online.fetch({ url: 'https://scan.test/', method: 'POST', headers: { get: (k: string) => headers.get(k) ?? null }, json: async () => JSON.parse(text) } as any, env);
  return { status: res.status, body: await res.json(), origin: res.headers.get('Access-Control-Allow-Origin') };
};

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-28T10:00:00Z') });
  vi.spyOn(console, 'error').mockImplementation(() => {});
  claude.read.mockReset().mockResolvedValue({ is_prescription: true, medicines: [] });
  saved = new Map();
  const counter = new (Counter as any)({ storage: { get: async (k: string) => structuredClone(saved.get(k)), put: async (k: string, v: unknown) => { saved.set(k, structuredClone(v)); } } });
  env = { PAGE, SCANS_PER_DAY: 3, SCANS_PER_VISITOR: 2, ANTHROPIC_API_KEY: 'key', COUNTER: { getByName: () => counter } };
});

it('reads a photo for anyone who uses the page', async () => {
  expect(await post()).toEqual({ status: 200, body: { is_prescription: true, medicines: [] }, origin: PAGE });
  expect(claude.read).toHaveBeenCalledExactlyOnceWith(JPEG, { apiKey: 'key' });
});
it('stops one visitor before the scans of the day are gone, then everyone, until the next day', async () => {
  await post(); await post();
  expect(await post()).toMatchObject({ status: 429, body: { error: 'visitor' } });
  expect((await post('2.2.2.2')).status).toBe(200);
  expect(await post('3.3.3.3')).toMatchObject({ status: 429, body: { error: 'limit' } });
  expect(claude.read).toHaveBeenCalledTimes(3);
  expect(JSON.stringify([...saved])).not.toContain('1.1.1.1');
  vi.setSystemTime(new Date('2026-12-29T00:00:01Z'));
  expect((await post()).status).toBe(200);
});
it('counts the IPv6 addresses of one home as one visitor', async () => {
  await post('2001:db8:0:1::5'); await post('2001:db8:0:1:aaaa:bbbb:cccc:dddd');
  expect((await post('2001:db8::1:0:0:0:9')).body).toEqual({ error: 'visitor' });
  expect((await post('2001:db8:0:2::5')).status).toBe(200);
});
it('refuses other websites and what is not a photo, without using up a scan', async () => {
  expect((await post('1.1.1.1', undefined, 'https://other.example')).body).toEqual({ error: 'failed' });
  expect((await post('1.1.1.1', { image: 'hello' })).body).toEqual({ error: 'photo' });
  expect((await post('1.1.1.1', { image: `/9j/${'A'.repeat(4_000_000)}` })).body).toEqual({ error: 'photo' });
  expect(claude.read).not.toHaveBeenCalled();
  expect(saved.size).toBe(0);
});
it('is off until the key is set', async () => {
  delete env.ANTHROPIC_API_KEY;
  expect((await post()).body).toEqual({ error: 'setup' });
});
it('lets the page ask before it sends', async () => {
  const res = await online.fetch(new Request('https://scan.test/', { method: 'OPTIONS' }), env);
  expect([res.status, res.headers.get('Access-Control-Allow-Origin')]).toEqual([204, PAGE]);
});
