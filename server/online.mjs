import { DurableObject } from 'cloudflare:workers';
import { accountRoute, stopPage } from './account.mjs';
import { readPrescription, ScanError } from './scan.mjs';

export { Account } from './account.mjs';

/** About 3 MB of photo. The page sends far less. */
const MAX_LENGTH = 4_000_000;
const STATUS = { photo: 400, busy: 429, limit: 429, visitor: 429 };

/** One of these counts for everyone, so that the limits hold wherever a request arrives. */
export class Counter extends DurableObject {
  /** Uses up one scan, or one email. Returns 'limit' or 'visitor' if there is none left today. */
  async take(address, perDay, perVisitor) {
    const day = new Date().toISOString().slice(0, 10);
    let today = await this.ctx.storage.get('today');
    if (today?.day !== day) today = { day, scans: 0, salt: crypto.randomUUID(), visitors: {} };
    if (today.scans >= perDay) return 'limit';
    // The address itself is not stored, only a mark that changes every day.
    const mark = Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(today.salt + address))).toString('hex');
    const used = today.visitors[mark] ?? 0;
    if (used >= perVisitor) return 'visitor';
    today.scans++;
    today.visitors[mark] = used + 1;
    await this.ctx.storage.put('today', today);
    return null;
  }
}

/** One home or phone often has a whole block of IPv6 addresses, which share their first four groups. */
function visitor(request) {
  const ip = request.headers.get('CF-Connecting-IP') ?? 'unknown';
  if (!ip.includes(':')) return ip;
  const [start, end] = ip.split('::'), groups = start ? start.split(':') : [];
  if (end !== undefined) groups.push(...Array(8 - groups.length - (end ? end.split(':').length : 0)).fill('0'), ...(end ? end.split(':') : []));
  return groups.slice(0, 4).join(':');
}

async function scan(request, env) {
  if (!env.ANTHROPIC_API_KEY) throw new ScanError('setup', 'ANTHROPIC_API_KEY is missing.');
  // Keeps other websites from using the scanner. A program can still pretend, so the limits below are what counts.
  if (request.headers.get('Origin') !== env.PAGE) throw new ScanError('failed', 'The request did not come from the page.');
  if (!(Number(request.headers.get('Content-Length')) <= MAX_LENGTH)) throw new ScanError('photo', 'The photo is too large.');
  const image = (await request.json().catch(() => null))?.image;
  // The first bytes of a JPEG. Checking all of it would use up the free plan's 10 ms of computing.
  if (typeof image !== 'string' || !image.startsWith('/9j/')) throw new ScanError('photo', 'The request had no JPEG photo.');
  const none = await env.COUNTER.getByName('all').take(visitor(request), env.SCANS_PER_DAY, env.SCANS_PER_VISITOR);
  if (none) throw new ScanError(none, 'No scans left today.');
  return readPrescription(image, { apiKey: env.ANTHROPIC_API_KEY });
}

/** Handles POST / with { image: <base64 JPEG> }, and the accounts in account.mjs. Photos are not stored or logged. */
export default {
  async fetch(request, env) {
    const headers = { 'Access-Control-Allow-Origin': env.PAGE, 'Access-Control-Allow-Headers': 'Content-Type, Authorization', 'Access-Control-Max-Age': '86400' };
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    const path = new URL(request.url).pathname;
    if (path === '/stop') return stopPage(request, env);
    if (request.method !== 'POST') return new Response('The Sanotick scanner is running. Open the app to use it.', { headers });
    if (path.startsWith('/account/')) return accountRoute(path.slice(9), request, env, visitor(request), headers);
    try {
      return Response.json(await scan(request, env), { headers });
    } catch (e) {
      console.error(`Prescription scan: ${e.message}`);
      const code = e instanceof ScanError ? e.code : 'failed';
      return Response.json({ error: code }, { status: STATUS[code] ?? 502, headers });
    }
  },
};
