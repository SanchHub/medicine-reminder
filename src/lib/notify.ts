import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { planAlerts, type PlannedAlert } from './plan';
import type { Data, DoseRef } from './types';

const DOSE_CHANNEL = 'medicines', VISIT_CHANNEL = 'visits', ONE = 'dose', MANY = 'doses';
export const TAKEN = 'taken', LATER = 'later';
const native = Platform.OS !== 'web';
/** iPhones keep at most 64 waiting alerts. */
const LIMIT = Platform.OS === 'ios' ? 60 : 200;

export type Permission = { alerts: 'on' | 'off' | 'ask'; exact: boolean };
type Payload = { mr: true; kind: PlannedAlert['kind'] | 'test'; doses: DoseRef[] };

export async function setUp() {
  if (!native) return;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldPlaySound: true, shouldSetBadge: false, shouldShowBanner: true, shouldShowList: true }),
  });
  if (Platform.OS === 'android') {
    const shared = { importance: Notifications.AndroidImportance.MAX, vibrationPattern: [0, 400, 200, 400], lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC };
    await Notifications.setNotificationChannelAsync(DOSE_CHANNEL, { name: 'Medicines', ...shared });
    await Notifications.setNotificationChannelAsync(VISIT_CHANNEL, { name: 'Tests and appointments', ...shared });
  }
  // The buttons open the app, so the person sees that the dose was marked.
  const buttons = (label: string) => [
    { identifier: TAKEN, buttonTitle: label, options: { opensAppToForeground: true } },
    { identifier: LATER, buttonTitle: 'In 10 minutes', options: { opensAppToForeground: true } },
  ];
  await Notifications.setNotificationCategoryAsync(ONE, buttons('I took it'));
  await Notifications.setNotificationCategoryAsync(MANY, buttons('I took all'));
}

export async function getPermission(): Promise<Permission> {
  if (!native) return { alerts: 'off', exact: true };
  const p = await Notifications.getPermissionsAsync();
  const granted = p.granted || p.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL;
  const exact = Platform.OS === 'android' ? (await Notifications.getExactAlarmPermissionsAsync()).granted : true;
  return { alerts: granted ? 'on' : p.canAskAgain ? 'ask' : 'off', exact };
}
export async function askPermission(): Promise<Permission> {
  if (native) await Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowSound: true, allowBadge: false } });
  return getPermission();
}
export async function askExact() {
  if (Platform.OS === 'android') await Notifications.requestExactAlarmPermissionsAsync();
}

function request(id: string, a: Pick<PlannedAlert, 'at' | 'title' | 'body' | 'doses'> & { kind: Payload['kind'] }): Notifications.NotificationRequestInput {
  const data: Payload = { mr: true, kind: a.kind, doses: a.doses };
  const visit = a.kind === 'visit';
  return {
    identifier: id,
    content: {
      title: a.title, body: a.body, data, sound: 'default', interruptionLevel: 'timeSensitive',
      ...(a.doses.length ? { categoryIdentifier: a.doses.length > 1 ? MANY : ONE } : {}),
    },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: a.at, channelId: visit ? VISIT_CHANNEL : DOSE_CHANNEL, delivery: 'alarmClock' },
  };
}

let queue: Promise<unknown> = Promise.resolve();
/** Make the phone's waiting alerts match the plan. Runs one at a time, in order. */
export function syncAlerts(data: Data, exact: boolean): Promise<void> {
  const run = async () => {
    if (!native) return;
    const want = new Map(planAlerts(data, Date.now(), LIMIT).map((a) => [`${a.id}${exact ? 'x' : ''}`, a]));
    const waiting = await Notifications.getAllScheduledNotificationsAsync();
    for (const n of waiting) {
      if (!n.identifier.startsWith('mr_')) continue;
      if (want.has(n.identifier)) want.delete(n.identifier);
      else await Notifications.cancelScheduledNotificationAsync(n.identifier);
    }
    for (const [id, a] of want) if (a.at > Date.now()) await Notifications.scheduleNotificationAsync(request(id, a));
    await clearHandled(data);
  };
  const next = queue.then(run);
  queue = next.catch(() => {});
  return next;
}

/** Remove alerts from the notification list once every dose in them has been marked. */
async function clearHandled(data: Data) {
  for (const n of await Notifications.getPresentedNotificationsAsync()) {
    const p = payloadOf(n.request);
    if (!p?.doses.length) continue;
    const handled = p.doses.every((r) => data.log[r.date]?.[r.key]);
    if (handled) await Notifications.dismissNotificationAsync(n.request.identifier);
  }
}

export async function sendTest() {
  if (!native) return;
  await Notifications.scheduleNotificationAsync(
    request('test', { at: Date.now() + 10_000, title: 'This is a test reminder', body: 'Your medicine reminders will look and sound like this.', kind: 'test', doses: [] }),
  );
}

function payloadOf(r: Notifications.NotificationRequest): Payload | null {
  const d = r.content.data as Partial<Payload> | undefined;
  return d?.mr && Array.isArray(d.doses) ? (d as Payload) : null;
}
export type Tap = { action: 'taken' | 'later' | 'open'; kind: Payload['kind']; doses: DoseRef[] };
/** Calls back for each tapped alert, including the one that launched the app. */
export function onTap(handle: (t: Tap) => void): () => void {
  if (!native) return () => {};
  let last = '';
  const take = (r: Notifications.NotificationResponse | null) => {
    if (!r) return;
    const id = `${r.notification.request.identifier}|${r.actionIdentifier}|${r.notification.date}`;
    const p = payloadOf(r.notification.request);
    if (id === last) return;
    last = id;
    Notifications.clearLastNotificationResponse();
    if (p) handle({ action: r.actionIdentifier === TAKEN ? 'taken' : r.actionIdentifier === LATER ? 'later' : 'open', kind: p.kind, doses: p.doses });
  };
  const sub = Notifications.addNotificationResponseReceivedListener(take);
  take(Notifications.getLastNotificationResponse());
  return () => sub.remove();
}
