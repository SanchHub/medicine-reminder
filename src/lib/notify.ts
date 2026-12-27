// The phone's alerts. The web version is notify.web.ts, and has the same exports.
import { isRunningInExpoGo } from 'expo';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { isLoud, planAlerts, type PlannedAlert } from './plan';
import type { Data, DoseRef } from './types';

const DOSE_CHANNEL = 'medicines', LOUD_CHANNEL = 'medicines-loud', VISIT_CHANNEL = 'visits', ONE = 'dose', MANY = 'doses';
export const TAKEN = 'taken', LATER = 'later';
/** iPhones keep at most 64 waiting alerts. */
const LIMIT = Platform.OS === 'ios' ? 60 : 200;
/** Expo Go cannot play the app's own sound, so there it rings more often instead. */
export const ownSound = !isRunningInExpoGo();
export const RING_AGAIN = ownSound ? 2 : 4;
const ALARM = 'dose_alarm.wav';
/** In Expo Go, the iPhone's ringtone and its usual alert sound take turns. */
const soundFor = (loud: boolean, ring: number) => (!loud ? 'default' : ownSound ? ALARM : Platform.OS === 'ios' && ring % 2 === 0 ? 'defaultRingtone' : 'default');

export type Permission = { alerts: 'on' | 'off' | 'ask'; exact: boolean };
type Payload = { mr: true; kind: PlannedAlert['kind'] | 'test'; doses: DoseRef[] };

export async function setUp() {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldPlaySound: true, shouldSetBadge: false, shouldShowBanner: true, shouldShowList: true }),
  });
  if (Platform.OS === 'android') {
    const shared = { importance: Notifications.AndroidImportance.MAX, vibrationPattern: [0, 400, 200, 400], lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC };
    await Notifications.setNotificationChannelAsync(DOSE_CHANNEL, { name: 'Medicines', ...shared });
    // An alarm sound follows the phone's alarm volume, so it is heard when the ringer is low or silent.
    await Notifications.setNotificationChannelAsync(LOUD_CHANNEL, {
      name: 'Medicines, loud alarm', ...shared, vibrationPattern: [0, 800, 400, 800, 400, 800],
      ...(ownSound ? { sound: ALARM } : {}),
      audioAttributes: { usage: Notifications.AndroidAudioUsage.ALARM, contentType: Notifications.AndroidAudioContentType.SONIFICATION, flags: { enforceAudibility: false, requestHardwareAudioVideoSynchronization: false } },
    });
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
  const p = await Notifications.getPermissionsAsync();
  const granted = p.granted || p.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL;
  const exact = Platform.OS === 'android' ? (await Notifications.getExactAlarmPermissionsAsync()).granted : true;
  return { alerts: granted ? 'on' : p.canAskAgain ? 'ask' : 'off', exact };
}
export async function askPermission(): Promise<Permission> {
  await Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowSound: true, allowBadge: false } });
  return getPermission();
}
export async function askExact() {
  if (Platform.OS === 'android') await Notifications.requestExactAlarmPermissionsAsync();
}

function request(id: string, a: Pick<PlannedAlert, 'at' | 'title' | 'body' | 'doses' | 'ring'> & { kind: Payload['kind'] }, wantLoud: boolean): Notifications.NotificationRequestInput {
  const data: Payload = { mr: true, kind: a.kind, doses: a.doses };
  const visit = a.kind === 'visit', loud = wantLoud && (a.kind === 'dose' || a.kind === 'test');
  return {
    identifier: id,
    content: {
      title: a.title, body: a.body, data, sound: soundFor(loud, a.ring), interruptionLevel: 'timeSensitive',
      ...(a.doses.length ? { categoryIdentifier: a.doses.length > 1 ? MANY : ONE } : {}),
    },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: a.at, channelId: visit ? VISIT_CHANNEL : loud ? LOUD_CHANNEL : DOSE_CHANNEL, delivery: 'alarmClock' },
  };
}

let queue: Promise<unknown> = Promise.resolve();
/** Make the phone's waiting alerts match the plan. Runs one at a time, in order. */
export function syncAlerts(data: Data, exact: boolean): Promise<void> {
  const run = async () => {
    const loud = isLoud(data);
    const want = new Map(planAlerts(data, Date.now(), LIMIT, loud ? RING_AGAIN : 0).map((a) => [`${a.id}${exact ? 'x' : ''}${loud ? 'l' : ''}`, a]));
    const waiting = await Notifications.getAllScheduledNotificationsAsync();
    for (const n of waiting) {
      if (!n.identifier.startsWith('mr_')) continue;
      if (want.has(n.identifier)) want.delete(n.identifier);
      else await Notifications.cancelScheduledNotificationAsync(n.identifier);
    }
    for (const [id, a] of want) if (a.at > Date.now()) await Notifications.scheduleNotificationAsync(request(id, a, loud));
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

export async function sendTest(loud: boolean) {
  await Notifications.scheduleNotificationAsync(
    request('test', { at: Date.now() + 10_000, title: 'This is a test reminder', body: 'Your medicine reminders will look and sound like this.', kind: 'test', ring: 0, doses: [] }, loud),
  );
}

function payloadOf(r: Notifications.NotificationRequest): Payload | null {
  const d = r.content.data as Partial<Payload> | undefined;
  return d?.mr && Array.isArray(d.doses) ? (d as Payload) : null;
}
export type Tap = { action: 'taken' | 'later' | 'open'; kind: Payload['kind']; doses: DoseRef[]; /** Words to show in the app. Only the web version needs them. */ text?: string };
/** Stops the alarm sound. A phone does that itself, so only the web version has to. */
export function silence() {}
/** Calls back for each tapped alert, including the one that launched the app. */
export function onTap(handle: (t: Tap) => void): () => void {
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
