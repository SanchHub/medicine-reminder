import { beforeEach, expect, it, vi } from 'vitest';

const claude = vi.hoisted(() => ({ read: vi.fn() }));
vi.mock('cloudflare:workers', () => ({ DurableObject: class { constructor(public ctx: unknown) {} } }));
vi.mock('../server/scan.mjs', async (real) => ({ ...(await real<object>()), readPrescription: claude.read }));
import online, { Counter } from '../server/online.mjs';

const JPEG = '/9j/4AAQSkZJRg==', PAGE = 'https://sanchhub.github.io';
let env: any;
const post = async (code: string, body: unknown = { image: JPEG }, who = '1.1.1.1') => {
  const text = JSON.stringify(body);
  const res = await online.fetch(new Request('https://scan.test/', { method: 'POST', body: text, headers: { 'X-Access-Code': encodeURIComponent(code), 'Content-Length': String(text.length), 'CF-Connecting-IP': who } }), env);
  return { status: res.status, body: await res.json(), origin: res.headers.get('Access-Control-Allow-Origin') };
};

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-28T10:00:00Z') });
  vi.spyOn(console, 'error').mockImplementation(() => {});
  // Only Cloudflare has this one.
  (crypto.subtle as any).timingSafeEqual ??= (a: ArrayBuffer, b: ArrayBuffer) => Buffer.from(a).equals(Buffer.from(b));
  claude.read.mockReset().mockResolvedValue({ is_prescription: true, medicines: [] });
  const saved = new Map(), counter = new (Counter as any)({ storage: { get: async (k: string) => saved.get(k), put: async (k: string, v: unknown) => { saved.set(k, v); } } });
  env = { PAGE, SCANS_PER_DAY: 2, ANTHROPIC_API_KEY: 'key', ACCESS_CODE: 'Blue Kettle 42', COUNTER: { getByName: () => counter } };
});

it('reads a photo for someone with the code, in any letter case', async () => {
  expect(await post(' blue kettle 42')).toEqual({ status: 200, body: { is_prescription: true, medicines: [] }, origin: PAGE });
  expect(claude.read).toHaveBeenCalledExactlyOnceWith(JPEG, { apiKey: 'key' });
});
it('never calls the AI without the right code, and stops guessing', async () => {
  for (let i = 0; i < 10; i++) expect((await post(i ? 'guess' : '')).body).toEqual({ error: 'code' });
  expect((await post('Blue Kettle 42')).body).toEqual({ error: 'tries' });
  expect(claude.read).not.toHaveBeenCalled();
  expect((await post('Blue Kettle 42', undefined, '2.2.2.2')).status).toBe(200);
  vi.advanceTimersByTime(3_600_001);
  expect((await post('Blue Kettle 42')).status).toBe(200);
});
it('stops at the daily limit, and starts again the next day', async () => {
  await post('Blue Kettle 42'); await post('Blue Kettle 42');
  expect(await post('Blue Kettle 42')).toMatchObject({ status: 429, body: { error: 'limit' } });
  expect(claude.read).toHaveBeenCalledTimes(2);
  vi.setSystemTime(new Date('2026-12-29T00:00:01Z'));
  expect((await post('Blue Kettle 42')).status).toBe(200);
});
it('refuses what is not a photo without using up a scan', async () => {
  expect((await post('Blue Kettle 42', { image: 'hello' })).body).toEqual({ error: 'photo' });
  expect((await post('Blue Kettle 42', { image: `/9j/${'A'.repeat(4_000_000)}` })).body).toEqual({ error: 'photo' });
  await post('Blue Kettle 42');
  expect((await post('Blue Kettle 42')).status).toBe(200);
});
it('is off until the key and a long enough code are set', async () => {
  env.ACCESS_CODE = '1234';
  expect((await post('1234')).body).toEqual({ error: 'setup' });
});
it('lets the page ask before it sends', async () => {
  const res = await online.fetch(new Request('https://scan.test/', { method: 'OPTIONS' }), env);
  expect([res.status, res.headers.get('Access-Control-Allow-Headers')]).toEqual([204, 'Content-Type, X-Access-Code']);
});
