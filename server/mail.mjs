/** Emails go out through Brevo (https://developers.brevo.com/docs/send-a-transactional-email.md). */
const API = 'https://api.brevo.com/v3/smtp/email';
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export const canMail = (env) => !!(env.BREVO_API_KEY && env.MAIL_FROM);
const esc = (s) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
/** The day is the patient's own, so it is never shifted to another time zone. */
export function longDay(day) {
  const d = new Date(`${day}T00:00:00Z`);
  return `${DAYS[d.getUTCDay()]}, ${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
}

/** `lines` are plain text. `stop` adds the link that ends the relative's copies. */
async function send(env, { to, cc, replyTo, subject, lines, stop }) {
  const p = (s) => `<p style="margin:0 0 16px">${s}</p>`;
  const htmlContent = `<div style="font:17px/1.5 Arial,sans-serif;color:#2A1519;max-width:520px;margin:0 auto;padding:24px">
<p style="margin:0 0 20px;font-size:20px;font-weight:bold;color:#CC1438">Sanotick</p>
${lines.map((l) => (Array.isArray(l) ? `<ul style="margin:0 0 16px">${l.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : p(esc(l)))).join('\n')}
${stop ? `<p style="margin:24px 0 0;font-size:14px;color:#6A565A">${esc(stop.name)}, if you do not want these emails, <a href="${esc(stop.url)}" style="color:#B00F2E">stop them here</a>.</p>` : ''}
</div>`;
  const res = await fetch(env.MAIL_API ?? API, {
    method: 'POST',
    headers: { 'api-key': env.BREVO_API_KEY, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ sender: { name: 'Sanotick', email: env.MAIL_FROM }, to: [to], ...(cc ? { cc: [cc] } : {}), ...(replyTo ? { replyTo } : {}), subject, htmlContent }),
    signal: AbortSignal.timeout(15_000),
  });
  // The answer can repeat an address, so only its status and code are kept.
  if (!res.ok) throw new Error(`The email service answered ${res.status} ${(await res.json().catch(() => null))?.code ?? ''}`);
}

export const sendCode = (env, email, code) => send(env, {
  to: { email }, subject: `${code} is your Sanotick code`,
  lines: [`Your code to sign in to Sanotick is ${code}.`, 'It works for 10 minutes. If you did not ask for it, you can ignore this email.'],
});

const people = ({ email, name, relative }, copied) => ({
  to: { email, name }, ...(copied ? { cc: { email: relative.email, name: relative.name }, replyTo: { email, name } } : {}),
});
export const sendAlert = (env, profile, days, stopUrl) => {
  const { name, relative } = profile;
  return send(env, {
    ...people(profile, stopUrl), subject: `${name}: no medicine ticked for 3 days`,
    lines: [
      `Hello ${name},`, 'Sanotick has not received a single tick for your medicines on these 3 days:', days.map(longDay),
      'If you took them, open Sanotick and tick them. If you missed them, ask your doctor or pharmacist what to do. Do not take extra doses to catch up.',
      ...(stopUrl ? [`${relative.name} (${relative.relation}) gets a copy because ${name} chose them. ${relative.name}, please check on ${name}.`] : []),
      'This can also happen when the phone is off or has no internet. Sanotick does not know whether the medicines were taken, and it is not an emergency service.',
      `Sanotick will not email about this again until ${name} ticks a medicine.`,
    ],
    stop: stopUrl && { name: relative.name, url: stopUrl },
  });
};
export const sendTest = (env, profile, stopUrl) => {
  const { name, relative } = profile;
  return send(env, {
    ...people(profile, stopUrl), subject: 'Test email from Sanotick',
    lines: [
      `Hello ${name},`, 'This is only a test. Nothing is wrong.',
      `If no medicine is ticked in Sanotick for 3 days in a row, an email like this one goes to you${stopUrl ? `, with a copy to ${relative.name} (${relative.relation})` : ''}.`,
    ],
    stop: stopUrl && { name: relative.name, url: stopUrl },
  });
};
