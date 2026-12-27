import { beforeEach, expect, it, vi } from 'vitest';
import { toDate } from '../src/lib/dates';
import { emptyData, findDose, markDose, saveMedicine } from '../src/lib/schedule';
import { onTap, syncAlerts } from '../src/lib/notify.web';

const DAY = '2026-12-26', NOW = toDate(DAY, '07:59').getTime(), KEY = 'm|08:00', MINUTE = 60_000;
const base = saveMedicine(emptyData(NOW), { id: 'm', name: 'Metformin', amount: 1, unit: 'tablet', food: 'after', times: ['08:00'], days: null, stock: null, remind: true }, NOW);

beforeEach(() => { vi.useFakeTimers({ now: NOW }); });

it('rings at the due time and a minute apart, until the dose is marked', async () => {
  const taps = vi.fn(), stop = onTap(taps);
  await syncAlerts(base, true);
  vi.advanceTimersByTime(MINUTE - 1);
  expect(taps).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1);
  expect(taps).toHaveBeenCalledExactlyOnceWith({ action: 'open', kind: 'dose', doses: [{ date: DAY, key: KEY }] });
  vi.advanceTimersByTime(MINUTE);
  expect(taps).toHaveBeenCalledTimes(2);
  await syncAlerts(markDose(base, findDose(base, { date: DAY, key: KEY }, Date.now())!, { s: 'taken', at: Date.now() }), true);
  vi.advanceTimersByTime(60 * MINUTE);
  expect(taps).toHaveBeenCalledTimes(2);
  stop();
});

it('says what a visit reminder is about', async () => {
  const taps = vi.fn(), stop = onTap(taps);
  await syncAlerts({ ...emptyData(NOW), visits: [{ id: 'v', kind: 'test', name: 'Blood test', place: 'City Lab', date: DAY, time: '10:30', note: '', rem: ['hours'], done: false }] }, true);
  vi.advanceTimersByTime(31 * MINUTE);
  expect(taps).toHaveBeenCalledOnce();
  expect(taps.mock.calls[0][0].text).toContain('Blood test');
  stop();
});
