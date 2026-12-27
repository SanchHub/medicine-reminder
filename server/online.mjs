import { DurableObject } from 'cloudflare:workers';
import { readPrescription, ScanError } from './scan.mjs';

/** About 3 MB of photo. The page sends far less. */
const MAX_LENGTH = 4_000_000;
const WRONG_CODES_PER_HOUR = 10;
const SHORTEST_CODE = 8;
const STATUS = { code: 401, photo: 400, busy: 429, limit: 429, tries: 429 };

/** One of these counts for everyone, so that the daily limit holds wherever a request arrives. */
export class Counter extends DurableObject {
  /** Wrong codes by address, in memory only, so that no addresses are stored. */
  wrong = new Map();

  blocked(who) {
    const recent = (this.wrong.get(who) ?? []).filter((t) => Date.now() - t < 3_600_000);
    if (recent.length) this.wrong.set(who, recent); else this.wrong.delete(who);
    return recent.length >= WRONG_CODES_PER_HOUR;
  }
  addWrong(who) { this.wrong.set(who, [...(this.wrong.get(who) ?? []), Date.now()]); }

  async take(limit) {
    const day = new Date().toISOString().slice(0, 10), was = await this.ctx.storage.get('scans');
    const count = was?.day === day ? was.count : 0;
    if (count >= limit) return false;
    await this.ctx.storage.put('scans', { day, count: count + 1 });
    return true;
  }
}

async function sameCode(a, b) {
  const [x, y] = await Promise.all([a, b].map((s) => crypto.subtle.digest('SHA-256', new TextEncoder().encode(s.trim().toLowerCase()))));
  return crypto.subtle.timingSafeEqual(x, y);
}

function codeFrom(request) {
  // The page encodes the code, because a header cannot hold every letter.
  try { return decodeURIComponent(request.headers.get('X-Access-Code') ?? ''); } catch { return ''; }
}

async function scan(request, env) {
  if (!env.ANTHROPIC_API_KEY || !env.ACCESS_CODE || env.ACCESS_CODE.trim().length < SHORTEST_CODE) throw new ScanError('setup', `ANTHROPIC_API_KEY or ACCESS_CODE is missing, or the code is shorter than ${SHORTEST_CODE} characters.`);
  const counter = env.COUNTER.getByName('all'), who = request.headers.get('CF-Connecting-IP') ?? 'unknown';
  if (await counter.blocked(who)) throw new ScanError('tries', 'Too many wrong codes.');
  if (!(await sameCode(codeFrom(request), env.ACCESS_CODE))) {
    await counter.addWrong(who);
    throw new ScanError('code', 'Wrong code.');
  }
  if (!(Number(request.headers.get('Content-Length')) <= MAX_LENGTH)) throw new ScanError('photo', 'The photo is too large.');
  const image = (await request.json().catch(() => null))?.image;
  // The first bytes of a JPEG. Checking all of it would use up the free plan's 10 ms of computing.
  if (typeof image !== 'string' || !image.startsWith('/9j/')) throw new ScanError('photo', 'The request had no JPEG photo.');
  if (!(await counter.take(env.SCANS_PER_DAY))) throw new ScanError('limit', `More than ${env.SCANS_PER_DAY} scans today.`);
  return readPrescription(image, { apiKey: env.ANTHROPIC_API_KEY });
}

/** Handles POST with { image: <base64 JPEG> } and the code in X-Access-Code. Photos are not stored or logged. */
export default {
  async fetch(request, env) {
    const headers = { 'Access-Control-Allow-Origin': env.PAGE, 'Access-Control-Allow-Headers': 'Content-Type, X-Access-Code', 'Access-Control-Max-Age': '86400', Vary: 'Origin' };
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    if (request.method !== 'POST') return new Response('The Sanotick scanner is running. Open the app to use it.', { headers });
    try {
      return Response.json(await scan(request, env), { headers });
    } catch (e) {
      console.error(`Prescription scan: ${e.message}`);
      const code = e instanceof ScanError ? e.code : 'failed';
      return Response.json({ error: code }, { status: STATUS[code] ?? 502, headers });
    }
  },
};
