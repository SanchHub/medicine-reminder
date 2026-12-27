// The web version of notify.ts, with the same exports. A page cannot wake itself up once it
// is closed, so reminders ring only while it is open.
import type { Permission, Tap } from './notify';
import { isLoud, planAlerts, type PlannedAlert } from './plan';
import type { Data } from './types';

export const ownSound = true, RING_AGAIN = 2;
/** The store renews the plan every hour, so timers need not reach further than this. */
const AHEAD = 2 * 3_600_000;
const SHORT = 3000;

let sound: HTMLAudioElement | null = null, cut: ReturnType<typeof setTimeout> | undefined;
export function silence() {
  clearTimeout(cut);
  if (sound) { sound.pause(); sound.currentTime = 0; }
}
function play(loud: boolean) {
  if (!sound) return;
  silence();
  sound.muted = false;
  // Refused if nobody has touched the page yet. The reminder still shows.
  sound.play().catch(() => {});
  if (!loud) cut = setTimeout(silence, SHORT);
}

export async function setUp() {
  if (sound) return;
  const el = sound = new Audio(require('../../assets/dose_alarm.wav'));
  // Browsers allow sound only after a touch or click, so start it once, muted, on the first one.
  document.addEventListener('click', () => {
    if (!el.paused) return;
    el.muted = true;
    el.play().then(() => { if (el.muted) { el.pause(); el.currentTime = 0; } }).catch(() => {}).finally(() => { el.muted = false; });
  }, { once: true });
}
export const getPermission = async (): Promise<Permission> => ({ alerts: 'on', exact: true });
export const askPermission = getPermission;
export async function askExact() {}
export async function sendTest(loud: boolean) { play(loud); }

let handle: ((t: Tap) => void) | null = null;
export function onTap(f: (t: Tap) => void): () => void {
  handle = f;
  return () => { if (handle === f) handle = null; };
}

function ring(a: PlannedAlert, loud: boolean) {
  play(loud && a.kind === 'dose');
  handle?.({ action: 'open', kind: a.kind, doses: a.doses, ...(a.kind === 'visit' ? { text: `${a.title}\n${a.body}` } : {}) });
}
let timers: ReturnType<typeof setTimeout>[] = [];
export async function syncAlerts(data: Data, _exact: boolean) {
  timers.forEach(clearTimeout);
  const now = Date.now(), loud = isLoud(data);
  timers = planAlerts(data, now, 200, loud ? RING_AGAIN : 0)
    .filter((a) => a.kind !== 'refresh' && a.at - now < AHEAD)
    .map((a) => setTimeout(() => ring(a, loud), a.at - now));
}
