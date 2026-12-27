import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { isComplete, missing, toDrafts } from '../src/lib/scan';
import { scanRoute } from '../server/scan.mjs';

const line = (over = {}) => ({ name: 'Metformin 500 mg', written: 'Tab Metformin 500mg 1-0-1 PC x 30 days', unit: 'tablet', doses: [{ when: 'morning', amount: 1 }, { when: 'night', amount: 1 }], food: 'after', repeat: 'daily', weekdays: [], as_needed: false, duration: null, unsure: [], ...over });
const read = (...medicines: unknown[]) => {
  let n = 0;
  return toDrafts({ is_prescription: true, medicines }, [{ name: 'Aspirin 75 mg' }], () => `m${++n}`)!;
};

describe('reading a prescription', () => {
  it('turns parts of the day into times', () => {
    const [d] = read(line());
    expect(d.med).toEqual({ id: 'm1', name: 'Metformin 500 mg', amount: 1, unit: 'tablet', food: 'after', times: ['08:00', '20:00'], days: null, stock: null, remind: true });
    expect([isComplete(d.med), d.notes]).toEqual([true, []]);
    expect(read(line({ doses: [{ when: '07:30', amount: 1 }] }))[0].med.times).toEqual(['07:30']);
  });
  it('leaves what the paper does not say for the person to fill in', () => {
    expect(missing(read(line({ doses: [{ when: 'morning', amount: null }] }))[0].med)).toEqual(['how much to take']);
    expect(missing(read(line({ repeat: 'other' }))[0].med)).toEqual(['the days']);
    expect(missing(read(line({ repeat: 'weekdays' }))[0].med)).toEqual(['the days']);
    expect(missing(read(line({ name: ' ', doses: [] }))[0].med)).toEqual(['the name', 'how much to take', 'the times']);
  });
  it('does not drop a time it cannot understand', () => {
    expect(missing(read(line({ doses: [{ when: 'morning', amount: 1 }, { when: 'at bedtime', amount: 1 }] }))[0].med)).toEqual(['how much to take', 'the times']);
  });
  it('lists a medicine twice when the amount changes during the day', () => {
    const d = read(line({ doses: [{ when: 'morning', amount: 1 }, { when: 'afternoon', amount: 1 }, { when: 'night', amount: 2 }] }));
    expect(d.map((x) => [x.med.id, x.med.amount, x.med.times])).toEqual([['m1', 1, ['08:00', '13:00']], ['m2', 2, ['20:00']]]);
  });
  it('warns about doubts, courses, medicines taken when needed, and ones already added', () => {
    const [d] = read(line({ name: 'aspirin 75mg', unsure: ['amount', 'name'], as_needed: true, duration: '5 days' }));
    expect(d.notes).toHaveLength(4);
    expect(d.notes[0]).toBe('The AI was not sure about the name and the amount.');
  });
  it('does not offer types the app does not have', () => expect(read(line({ unit: 'other' }))[0].unsupported).toBe(true));
  it('tells other photos and broken answers apart', () => {
    expect(toDrafts({ is_prescription: false, medicines: [] }, [], () => 'x')).toBeNull();
    expect(() => toDrafts({ error: 'failed' }, [], () => 'x')).toThrow();
  });
});

describe('the scan server', () => {
  let server: Server;
  afterEach(() => { server.close(); vi.restoreAllMocks(); });
  const serve = async (reader: (image: string) => Promise<unknown>) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    server = createServer(scanRoute(reader));
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    return async (body: string, method = 'POST') => {
      const res = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/scan`, { method, ...(method === 'POST' && { body }) });
      return [res.status, await res.json()];
    };
  };
  const photo = JSON.stringify({ image: '/9j/AAAA' });

  it('passes on what was read', async () => {
    const post = await serve(async (image) => ({ image }));
    expect(await post(photo)).toEqual([200, { image: '/9j/AAAA' }]);
  });
  it('spends nothing on requests that are not photos', async () => {
    const reader = vi.fn(async () => ({}));
    const post = await serve(reader);
    expect(await post('', 'GET')).toEqual([405, { error: 'failed' }]);
    expect(await post('hello')).toEqual([400, { error: 'photo' }]);
    expect(await post('{"image":"iVBORw0K"}')).toEqual([400, { error: 'photo' }]);
    expect(await post(JSON.stringify({ image: `/9j/${'A'.repeat(9_000_000)}` }))).toEqual([400, { error: 'photo' }]);
    expect(reader).not.toHaveBeenCalled();
  });
  it('hides the cause of a failure from the phone', async () => {
    const post = await serve(async () => { throw new Error('secret detail'); });
    expect(await post(photo)).toEqual([502, { error: 'failed' }]);
  });
  it('stops after 40 scans in an hour', async () => {
    const post = await serve(async () => ({}));
    for (let i = 0; i < 40; i++) await post(photo);
    expect(await post(photo)).toEqual([429, { error: 'busy' }]);
  });
});
