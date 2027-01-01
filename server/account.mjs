import { DurableObject } from 'cloudflare:workers';
import { canMail, sendAlert, sendCode, sendTest } from './mail.mjs';

const MINUTE = 60_000, HOUR = 60 * MINUTE, DAY = 24 * HOUR;
const CODE_LIFE = 10 * MINUTE, CODE_TRIES = 5, CODES_PER_DAY = 8, TESTS_PER_DAY = 3;
/** Two alerts are never closer than this, whatever the app asks for. */
const ALERT_GAP = 2 * DAY;
const STATUS = { signin: 401, code: 400, details: 400, expired: 400, wait: 429, limit: 429, stopped: 409, setup: 503, mail: 502, failed: 500 };

const hex = (bytes) => Buffer.from(bytes).toString('hex');
const hash = async (s) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
const secret = () => hex(crypto.getRandomValues(new Uint8Array(24)));
const sixDigits = () => String(crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000).padStart(6, '0');

export function cleanEmail(v) {
  const s = typeof v === 'string' ? v.trim().toLowerCase() : '';
  return s.length <= 120 && /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(s) ? s : null;
}
/** Names go into emails to other people, so they can hold no link or markup. */
export function cleanName(v) {
  const s = typeof v === 'string' ? v.trim().replace(/\s+/g, ' ') : '';
  return s && s.length <= 40 && /^[\p{L}\p{M}\p{N}' ’().,-]+$/u.test(s) && !/[.,](?=\S)(?!\))/.test(s) ? s : null;
}
function cleanProfile(b) {
  const name = cleanName(b?.name), r = b?.relative, relative = { name: cleanName(r?.name), relation: cleanName(r?.relation), email: cleanEmail(r?.email) };
  return name && relative.name && relative.relation && relative.email && typeof b.on === 'boolean' ? { name, relative, on: b.on } : null;
}
/** When to send, unless the app says otherwise before then. It names no medicines. */
function cleanWatch(w) {
  if (w === null) return null;
  const days = w?.days;
  const ok = Number.isFinite(w?.at) && typeof w.run === 'string' && w.run.length <= 40 && Array.isArray(days) && days.length === 3 && days.every((d) => typeof d === 'string' && /^\d{4}-\d\d-\d\d$/.test(d) && !Number.isNaN(Date.parse(d)));
  return ok ? { at: w.at, run: w.run, days } : undefined;
}

/**
 * One per patient's email address. It holds the sign-in, who to copy, and the moment to send the email.
 * The app moves that moment later with every tick. If the app goes quiet, the alarm goes off.
 * Methods return { error } or a result, because errors lose their details on the way out.
 */
export class Account extends DurableObject {
  get(key) { return this.ctx.storage.get(key); }
  put(key, value) { return this.ctx.storage.put(key, value); }

  /** Uses up one of a day's share of something. */
  async use(key, most) {
    const day = new Date().toISOString().slice(0, 10), was = await this.get(key), n = was?.day === day ? was.n : 0;
    if (n >= most) return false;
    await this.put(key, { day, n: n + 1 });
    return true;
  }

  async requestCode(email) {
    const old = await this.get('code'), now = Date.now();
    if (old && now - old.sent < MINUTE) return { error: 'wait' };
    if (!(await this.use('codes', CODES_PER_DAY))) return { error: 'limit' };
    const code = sixDigits();
    await this.put('code', { hash: await hash(code), sent: now, tries: 0 });
    // Someone who never signs in leaves nothing behind.
    if (!(await this.get('email')) && !(await this.ctx.storage.getAlarm())) await this.ctx.storage.setAlarm(now + DAY);
    try {
      await sendCode(this.env, email, code);
      return {};
    } catch (e) {
      console.error(`Sign-in code: ${e.message}`);
      await this.ctx.storage.delete('code');
      return { error: 'mail' };
    }
  }

  async login(email, code) {
    const c = await this.get('code');
    if (!c || Date.now() - c.sent > CODE_LIFE || c.tries >= CODE_TRIES) return { error: 'expired' };
    // Counted before it is checked, so that guesses sent together are all counted.
    await this.put('code', { ...c, tries: c.tries + 1 });
    if ((await hash(code)) !== c.hash) return { error: 'code' };
    await this.ctx.storage.delete('code');
    const token = secret();
    // One phone at a time. A second one would not know about the first one's ticks.
    await this.ctx.storage.put({ email, session: await hash(token) });
    const profile = await this.get('profile');
    // The new phone starts its own count once the emails are turned on there.
    if (profile) await this.put('profile', { ...profile, on: false });
    await this.ctx.storage.delete('watch');
    await this.ctx.storage.deleteAlarm();
    return { token, ...(await this.state()) };
  }

  async state() {
    const profile = (await this.get('profile')) ?? null, sent = await this.get('sent');
    return { profile, sentAt: sent?.at ?? null, stopped: !!profile && (await this.isStopped(profile)) };
  }
  async isStopped(profile) { return ((await this.get('stopped')) ?? []).includes(profile.relative.email); }
  async stopUrl(profile, base) {
    if (await this.isStopped(profile)) return null;
    // The link names the address, so an old one cannot stop a relative chosen later.
    let key = await this.get('stopKey');
    if (!key) await this.put('stopKey', key = secret());
    return `${base}/stop?t=${await hash((await this.get('email')))}.${await hash(key + profile.relative.email)}`;
  }

  /** Everything the signed-in app can ask for. */
  async act(token, action, body, base) {
    const session = await this.get('session');
    if (!session || (await hash(token)) !== session) return { error: 'signin' };
    if (action === 'save') {
      const profile = cleanProfile(body);
      if (!profile) return { error: 'details' };
      await this.ctx.storage.put({ profile, base });
      return this.watch(profile.on ? cleanWatch(body.watch) : null);
    }
    if (action === 'sync') {
      const profile = await this.get('profile');
      return this.watch(profile?.on ? cleanWatch(body.watch) : null);
    }
    if (action === 'test') {
      const profile = await this.get('profile');
      if (!profile) return { error: 'details' };
      if (!(await this.use('tests', TESTS_PER_DAY))) return { error: 'limit' };
      try {
        await sendTest(this.env, { ...profile, email: await this.get('email') }, await this.stopUrl(profile, base));
        return this.state();
      } catch (e) {
        console.error(`Test email: ${e.message}`);
        return { error: 'mail' };
      }
    }
    if (action === 'logout') {
      // Without a phone to send ticks, an alert would always be false.
      const profile = await this.get('profile');
      if (profile) await this.put('profile', { ...profile, on: false });
      await this.ctx.storage.delete(['session', 'watch']);
      await this.ctx.storage.deleteAlarm();
      return {};
    }
    if (action === 'delete') {
      // Who asked to get no emails is kept, so that they stay left alone.
      const stopped = await this.get('stopped');
      await this.ctx.storage.deleteAlarm();
      await this.ctx.storage.deleteAll();
      if (stopped) await this.put('stopped', stopped);
      return {};
    }
    return { error: 'failed' };
  }

  async watch(watch) {
    if (watch === undefined) return { error: 'details' };
    const sent = await this.get('sent');
    // One email for each run of missed days.
    if (!watch || watch.run === sent?.run) {
      await this.ctx.storage.delete('watch');
      await this.ctx.storage.deleteAlarm();
    } else {
      await this.put('watch', watch);
      await this.ctx.storage.setAlarm(Math.max(watch.at, Date.now(), (sent?.at ?? -ALERT_GAP) + ALERT_GAP));
    }
    return this.state();
  }

  async alarm() {
    const [watch, profile, email, base] = [await this.get('watch'), await this.get('profile'), await this.get('email'), await this.get('base')];
    if (!email) {
      const stopped = await this.get('stopped');
      await this.ctx.storage.deleteAll();
      if (stopped) await this.put('stopped', stopped);
      return;
    }
    if (!watch || !profile?.on) return;
    try {
      await sendAlert(this.env, { ...profile, email }, watch.days, await this.stopUrl(profile, base));
      await this.put('sent', { run: watch.run, at: Date.now() });
      // A tick may have arrived while the email went out, and set a new moment.
      if ((await this.get('watch'))?.run === watch.run) await this.ctx.storage.delete('watch');
    } catch (e) {
      console.error(`Missed-days email: ${e.message}`);
      if ((await this.get('watch'))?.run === watch.run) await this.ctx.storage.setAlarm(Date.now() + HOUR);
    }
  }

  async stop(mark) {
    const profile = await this.get('profile'), key = await this.get('stopKey');
    if (!profile || !key || (await hash(key + profile.relative.email)) !== mark) return false;
    if (!(await this.isStopped(profile))) await this.put('stopped', [...((await this.get('stopped')) ?? []), profile.relative.email]);
    return true;
  }
}

const page = (body, status = 200) => new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="robots" content="noindex"><title>Sanotick emails</title><body style="font:18px/1.5 Arial,sans-serif;color:#2A1519;background:#F9F7F7;max-width:480px;margin:0 auto;padding:32px 20px"><h1 style="font-size:28px">Sanotick emails</h1>${body}`, { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-store' } });
/** Opening the link only asks. Mail programs open links by themselves to check them. */
export async function stopPage(request, env) {
  const [, id, mark] = /^([0-9a-f]{64})\.([0-9a-f]{64})$/.exec(new URL(request.url).searchParams.get('t') ?? '') ?? [];
  const gone = () => page('<p>This link no longer works. You may have been replaced as the contact, or the account was deleted.</p>', 404);
  if (!id) return gone();
  if (request.method !== 'POST') return page('<p>Do you want to stop getting copies of emails about missed medicines?</p><form method="post"><button style="font:bold 18px Arial;padding:14px 22px;border:0;border-radius:14px;background:#CC1438;color:#fff">Stop these emails</button></form>');
  return (await env.ACCOUNT.getByName(id).stop(mark)) ? page('<p>Done. You will not get these emails any more.</p>') : gone();
}

async function handle(action, request, env, visitor) {
  if (!canMail(env)) return { error: 'setup' };
  if (!(Number(request.headers.get('Content-Length')) <= 4000)) return { error: 'details' };
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object') return { error: 'details' };
  // Codes and tests go to an address at once, so everyone together has a daily limit. Alerts do not count.
  const mayMail = async () => !(await env.COUNTER.getByName('mail').take(visitor, env.MAILS_PER_DAY, env.MAILS_PER_VISITOR));
  if (action === 'code' || action === 'login') {
    const email = cleanEmail(body.email);
    if (!email) return { error: 'details' };
    const id = await hash(email), account = env.ACCOUNT.getByName(id);
    if (action === 'code') return (await mayMail()) ? account.requestCode(email) : { error: 'limit' };
    const answer = await account.login(email, String(body.code ?? '').replace(/\D/g, ''));
    return answer.token ? { ...answer, token: `${id}.${answer.token}` } : answer;
  }
  const [, id, token] = /^Bearer ([0-9a-f]{64})\.([0-9a-f]{48})$/.exec(request.headers.get('Authorization') ?? '') ?? [];
  if (!id) return { error: 'signin' };
  if (action === 'test' && !(await mayMail())) return { error: 'limit' };
  return env.ACCOUNT.getByName(id).act(token, action, body, new URL(request.url).origin);
}
/** Handles POST /account/<action>. */
export async function accountRoute(action, request, env, visitor, headers) {
  const answer = await handle(action, request, env, visitor).catch((e) => { console.error(`Account ${action}: ${e.message}`); return { error: 'failed' }; });
  return Response.json(answer, { status: answer.error ? STATUS[answer.error] : 200, headers });
}
