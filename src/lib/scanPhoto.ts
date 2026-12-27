import Constants from 'expo-constants';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';
import { savedScan, type Photo } from './savedScan';
export type { Photo };

/** Long enough for small handwriting, small enough to send quickly. */
const LONG_SIDE = 2000;
const TIMEOUT = 58_000;

/**
 * Where photos are read. While the app runs from a computer, that computer does it (metro.config.js).
 * An installed app needs EXPO_PUBLIC_SCAN_URL when it is built; without it, scanning is not offered.
 */
function findScanUrl(): string | null {
  if (process.env.EXPO_PUBLIC_SCAN_URL) return process.env.EXPO_PUBLIC_SCAN_URL;
  if (!__DEV__) return null;
  if (Platform.OS === 'web') return '/scan';
  const host = Constants.expoConfig?.hostUri?.split('/')[0];
  return host ? `http://${host}/scan` : null;
}
const scanUrl = findScanUrl();
/** The published web page shows everyone a made-up prescription and the answer the AI gave for it. */
export const sample = __DEV__ ? null : savedScan;
/** There, a real scan needs the code that server/online.mjs asks for. */
export const canScanWithCode = !!(sample && scanUrl);
export const canScan = !!(scanUrl || sample);

const PROBLEM = {
  setup: 'The AI service is not set up where the scanner runs.',
  busy: 'The AI service is busy. Wait a minute and try again.',
  photo: 'This photo could not be used. Try another one.',
  failed: 'The prescription could not be read. Try again, or add the medicines yourself.',
  offline: 'The scanner could not be reached. Check your internet connection and try again.',
  noScanner: 'The scanner is not running. If you run Sanotick from a computer, restart it there, then try again.',
  code: 'That code is not right. Check it and try again.',
  tries: 'Too many wrong codes. Wait an hour, then try again.',
  limit: 'Today’s scans are used up. Try again tomorrow, or use the sample.',
  camera: 'Sanotick is not allowed to use the camera. Allow it in your phone’s settings, or choose a photo.',
};
const SERVER_CODES = ['setup', 'busy', 'photo', 'code', 'tries', 'limit'] as const;
/** An error whose message can be shown to the person. */
export class ScanProblem extends Error {
  constructor(code: keyof typeof PROBLEM) { super(PROBLEM[code]); }
}

/** Returns null if the person closed the camera or the photo list. */
export async function getPhoto(from: 'camera' | 'library'): Promise<Photo | null> {
  if (from === 'camera' && !(await ImagePicker.requestCameraPermissionsAsync()).granted) throw new ScanProblem('camera');
  const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 1 };
  const picked = await (from === 'camera' ? ImagePicker.launchCameraAsync(options) : ImagePicker.launchImageLibraryAsync(options));
  return picked.canceled ? null : picked.assets[0];
}

/** Send the photo to be read, and return the AI's answer as it came. */
export async function readPhoto(photo: Photo, accessCode?: string): Promise<unknown> {
  let image: string | undefined;
  try {
    const work = ImageManipulator.manipulate(photo.uri);
    if (Math.max(photo.width, photo.height) > LONG_SIDE) work.resize(photo.width > photo.height ? { width: LONG_SIDE } : { height: LONG_SIDE });
    image = (await (await work.renderAsync()).saveAsync({ base64: true, compress: 0.8, format: SaveFormat.JPEG })).base64;
  } catch {}
  if (!image) throw new ScanProblem('photo');

  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), TIMEOUT);
  try {
    const res = await fetch(scanUrl!, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(accessCode ? { 'X-Access-Code': encodeURIComponent(accessCode.trim()) } : {}) }, body: JSON.stringify({ image: image.replace(/^data:[^,]*,/, '') }), signal: stop.signal });
    const answer = await res.json().catch(() => null);
    // A server without the scanner, such as one started before it was added, answers with a web page.
    if (!answer) throw new ScanProblem('noScanner');
    if (res.ok) return answer;
    throw new ScanProblem(SERVER_CODES.find((c) => c === answer.error) ?? 'failed');
  } catch (e) {
    throw e instanceof ScanProblem ? e : new ScanProblem('offline');
  } finally { clearTimeout(timer); }
}
