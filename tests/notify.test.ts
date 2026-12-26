import { beforeEach, describe, expect, it, vi } from 'vitest';
import { toDate } from '../src/lib/dates';
import { emptyData, findDose, markDose, saveMedicine } from '../src/lib/schedule';

type Request = { identifier: string; content: { data: unknown; categoryIdentifier?: string }; trigger: { date: number; delivery: string } };
const phone = vi.hoisted(() => ({ waiting: new Map<string, any>(), shown: [] as any[], tap: null as any, last: null as any, calls: 0 }));
vi.mock('expo', () => ({ isRunningInExpoGo: () => true }));
vi.mock('react-native', () => ({ Platform: { OS: 'ios' } }));
vi.mock('expo-notifications', () => ({
  SchedulableTriggerInputTypes: { DATE: 'date' },
  getAllScheduledNotificationsAsync: async () => [...phone.waiting.values()],
  scheduleNotificationAsync: async (r: Request) => { phone.calls++; phone.waiting.set(r.identifier, r); },
  cancelScheduledNotificationAsync: async (id: string) => { phone.waiting.delete(id); },
  getPresentedNotificationsAsync: async () => phone.shown,
  dismissNotificationAsync: async (id: string) => { phone.shown = phone.shown.filter((n) => n.request.identifier !== id); },
  addNotificationResponseReceivedListener: (f: unknown) => { phone.tap = f; return { remove: () => {} }; },
  getLastNotificationResponse: () => phone.last,
  clearLastNotificationResponse: () => { phone.last = null; },
}));
import { onTap, syncAlerts } from '../src/lib/notify';

const NOW = toDate('2026-12-26', '07:00').getTime(), DAY = '2026-12-26', KEY = 'm|08:00';
const base = saveMedicine(emptyData(NOW), { id: 'm', name: 'Metformin', amount: 1, unit: 'tablet', food: 'after', times: ['08:00', '20:00'], days: null, stock: null, remind: true }, NOW);
const taken = markDose(base, findDose(base, { date: DAY, key: KEY }, NOW)!, { s: 'taken', at: NOW });
const covers = (r: Request) => (r.content.data as any).doses.some((d: any) => d.date === DAY && d.key === KEY);

beforeEach(() => { vi.useFakeTimers({ now: NOW }); phone.waiting.clear(); phone.shown = []; phone.last = null; phone.calls = 0; });

describe('alerts on the phone', () => {
  it('schedules within the iPhone limit, and does nothing the second time', async () => {
    await syncAlerts(base, true);
    const n = phone.calls;
    expect(phone.waiting.size).toBe(n);
    expect(n).toBeGreaterThan(30);
    expect(n).toBeLessThanOrEqual(60);
    await syncAlerts(base, true);
    expect(phone.calls).toBe(n);
  });
  it('removes the alerts for a dose once it is taken, and leaves other apps parts alone', async () => {
    phone.waiting.set('test', { identifier: 'test', content: { data: {} } });
    await syncAlerts(base, true);
    expect([...phone.waiting.values()].filter((r) => r.content.data.doses).some(covers)).toBe(true);
    phone.shown = [...phone.waiting.values()].filter((r) => r.content.data.doses && covers(r)).slice(0, 1).map((request) => ({ request }));
    await syncAlerts(taken, true);
    expect([...phone.waiting.values()].filter((r) => r.content.data.doses).some(covers)).toBe(false);
    expect(phone.shown).toEqual([]);
    expect(phone.waiting.has('test')).toBe(true);
  });
  it('ends with the newest data when changes come quickly', async () => {
    await Promise.all([syncAlerts(base, true), syncAlerts(taken, true), syncAlerts(base, true), syncAlerts(taken, true)]);
    expect([...phone.waiting.values()].some(covers)).toBe(false);
  });
  it('rings again a minute apart until marked, taking turns between two sounds, unless loud is off', async () => {
    await syncAlerts(base, true);
    const first = () => [...phone.waiting.values()].filter((r) => covers(r) && r.trigger.date < NOW + 80 * 60_000).sort((a, b) => a.trigger.date - b.trigger.date);
    expect(first().map((r) => [(r.trigger.date - NOW) / 60_000, r.content.sound])).toEqual([[60, 'defaultRingtone'], [61, 'default'], [62, 'defaultRingtone'], [63, 'default'], [64, 'defaultRingtone']]);
    await syncAlerts({ ...base, loud: false }, true);
    expect(first().map((r) => r.content.sound)).toEqual(['default']);
    await syncAlerts(taken, true);
    expect(first()).toEqual([]);
  });
  it('handles the tap that opened the app once', () => {
    const response = { actionIdentifier: 'taken', notification: { date: 1, request: { identifier: 'mr_1', content: { data: { mr: true, kind: 'dose', doses: [{ date: DAY, key: KEY }] } } } } };
    phone.last = response;
    const handle = vi.fn();
    onTap(handle);
    phone.tap(response);
    expect(handle).toHaveBeenCalledTimes(1);
    expect(handle).toHaveBeenCalledWith({ action: 'taken', kind: 'dose', doses: [{ date: DAY, key: KEY }] });
  });
});
