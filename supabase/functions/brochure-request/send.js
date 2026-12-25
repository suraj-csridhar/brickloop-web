/* BL-030: email a home's approved brochure to the address a visitor gives. Plain JavaScript with no imports, so the Edge
   Function (Deno) and the Node tests load the same file.
   The visitor gives an email address only: no name, mobile, account or marketing consent. The database decides whether the
   home has an approved brochure, applies the limits and records the request (brochure_request_start, service role only).
   This file makes a signed link to the private file that works for 7 days, sends one email through Resend's HTTP API and
   records the result (brochure_request_finish). Nothing is said to be sent unless the email service accepted it.
   Secrets (Supabase dashboard, never in the repository):
     RESEND_API_KEY   the email service key
     BROCHURE_FROM    optional; the sender (defaults to Brickloop <info@brickloop.co.in>, Suraj's choice on 25 Dec 2026).
                      Its domain must be verified with the email service.
     SITE_URL         optional; the website address used in the email (defaults to the GitHub Pages copy) */

export const BUCKET = 'listing-brochures';
export const LINK_SECONDS = 7 * 24 * 3600;
export const SEND_URL = 'https://api.resend.com/emails';
export const TIMEOUT_MS = 10000;
export const DEFAULT_SITE = 'https://suraj-csridhar.github.io/brickloop-web/';
export const DEFAULT_FROM = 'Brickloop <info@brickloop.co.in>';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

// What the website shows for each answer, and the HTTP status it comes with
export const ANSWER = {
  sent: 200, already_sent: 200, sending: 202, bad_email: 400, bad_request: 400, no_brochure: 404,
  rate_limited: 429, failed: 502, unavailable: 503, error: 500,
};

export function serviceKey(env) {
  if (env.SUPABASE_SERVICE_ROLE_KEY) return env.SUPABASE_SERVICE_ROLE_KEY;
  try { const k = JSON.parse(env.SUPABASE_SECRET_KEYS || '{}'); return k.default || Object.values(k)[0] || ''; } catch { return ''; }
}

const esc = t => String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const mb = n => !n ? '' : n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// The day the link stops working, in India Standard Time, written out
export function istDay(ms) {
  const d = new Date(ms + 330 * 60000);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/* The email itself. Plain words, the project's own name, the link, when it stops working, where the floor plans are,
   that prices and availability come from an advisor, and why they got it. No offers, no other homes, no newsletter. */
export function buildEmail({ project, projectId, link, bytes, expiresMs, site }) {
  const page = `${site.replace(/\/?$/, '/')}#home/${encodeURIComponent(projectId)}`;
  const until = istDay(expiresMs), size = mb(bytes);
  const subject = `Brochure: ${project}`;
  const text = [
    'Hello,',
    '',
    `Here is the brochure you asked for: ${project}.`,
    '',
    `Download the brochure (PDF${size ? ', ' + size : ''}):`,
    link,
    '',
    `The link works until ${until}. After that, ask for the brochure again on the property page.`,
    '',
    `Floor plans are on the property page: ${page}`,
    '',
    'Prices and which homes are still available change often, and a brochure can be out of date. For the current price sheet, ask an advisor on the property page.',
    '',
    `You are getting this email because this address was entered on the Brickloop website to ask for this brochure. We will not email you again about it unless you ask.`,
    '',
    'Brickloop',
  ].join('\n');
  const p = s => `<p style="margin:0 0 16px">${s}</p>`;
  const html = `<!doctype html><html><body style="font-family:Georgia,serif;color:#1d1d1b;line-height:1.5;max-width:560px">
${p('Hello,')}
${p(`Here is the brochure you asked for: <b>${esc(project)}</b>.`)}
${p(`<a href="${esc(link)}" style="color:#1d1d1b">Download the brochure</a>${size ? ` (PDF, ${esc(size)})` : ''}`)}
${p(`The link works until ${esc(until)}. After that, ask for the brochure again on the <a href="${esc(page)}" style="color:#1d1d1b">property page</a>.`)}
${p(`Floor plans are on the <a href="${esc(page)}" style="color:#1d1d1b">property page</a>.`)}
${p('Prices and which homes are still available change often, and a brochure can be out of date. For the current price sheet, ask an advisor on the property page.')}
<p style="margin:0 0 16px;color:#6b6b66;font-size:14px">You are getting this email because this address was entered on the Brickloop website to ask for this brochure. We will not email you again about it unless you ask.</p>
${p('Brickloop')}
</body></html>`;
  return { subject, text, html };
}

async function hmac(key, msg) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(msg));
  return [...new Uint8Array(sig)].map(b => b.toString(16).padStart(2, '0')).join('');
}

/* One request from the website. Returns { code, body } where body.status is one of the ANSWER keys.
   headers: a plain object of lower-case request headers. */
export async function handle({ body, headers = {}, env, fetch: http = globalThis.fetch, now = () => Date.now(), log = () => {} }) {
  const out = (status, extra = {}) => ({ code: ANSWER[status] || 500, body: { status, ...extra } });
  const b = body && typeof body === 'object' ? body : {};
  // A form field people never see. Only automated form fillers type in it, so nothing is recorded or sent for them.
  if (typeof b.website === 'string' && b.website.trim()) return out('sent');
  const project = typeof b.project_id === 'string' ? b.project_id.trim() : '';
  const email = typeof b.email === 'string' ? b.email.trim().toLowerCase() : '';
  const requestId = typeof b.request_id === 'string' && UUID.test(b.request_id) ? b.request_id.toLowerCase() : null;
  if (!project || project.length > 100) return out('bad_request');
  if (!email || email.length > 254 || !EMAIL.test(email)) return out('bad_email');

  const base = String(env.SUPABASE_URL || '').replace(/\/+$/, ''), key = serviceKey(env);
  if (!base || !key) { log('brochure-request: database settings missing'); return out('error'); }
  const db = (path, init = {}) => http(`${base}${path}`, {
    ...init, headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', ...(init.headers || {}) },
  });
  const rpc = async (name, args) => {
    const r = await db(`/rest/v1/rpc/${name}`, { method: 'POST', body: JSON.stringify(args) });
    if (!r.ok) throw new Error(`database call ${name} failed (${r.status})`);
    const t = await r.text();
    return t ? JSON.parse(t) : null;
  };

  // A signed-in visitor: the request is kept with their account. A token that does not check out is simply ignored.
  let uid = null;
  const auth = String(headers.authorization || '');
  const token = /^Bearer\s+(\S+)$/i.exec(auth);
  if (token && token[1].split('.').length === 3) {
    try {
      const r = await http(`${base}/auth/v1/user`, { headers: { apikey: key, Authorization: `Bearer ${token[1]}` } });
      if (r.ok) { const u = await r.json(); if (u && typeof u.id === 'string' && UUID.test(u.id)) uid = u.id; }
    } catch { /* treated as a guest */ }
  }
  // The network address, scrambled with a secret and the day, so limits work without keeping addresses.
  const ip = String(headers['cf-connecting-ip'] || String(headers['x-forwarded-for'] || '').split(',')[0] || '').trim();
  const day = new Date(now()).toISOString().slice(0, 10);
  const ipHash = ip ? (await hmac(key, `${day}|${ip}`)).slice(0, 32) : null;

  let start;
  try { start = await rpc('brochure_request_start', { project, email, request_id: requestId, ip_hash: ipHash, uid }); }
  catch (e) { log('brochure-request: ' + (e instanceof Error ? e.message : 'start failed')); return out('error'); }
  const st = start && start.status;
  if (st === 'already_sent') return out('already_sent', { ref: start.ref });
  if (st === 'sending') return out('sending', start.ref ? { ref: start.ref } : {});
  if (st === 'failed') return out('failed', { ref: start.ref });
  if (st !== 'ok') return out(ANSWER[st] ? st : 'error');

  const ref = start.ref, delivery = start.delivery;
  const finish = async (sent, providerId, err, expires) => {
    try { await rpc('brochure_request_finish', { delivery, sent, provider_id: providerId || null, err: err || null, link_expires: expires || null }); }
    catch (e) { log('brochure-request: result not recorded for ' + ref); }
  };
  // Email sending must be set up before anything can go out. The request stays recorded, marked as not sent.
  const apiKey = env.RESEND_API_KEY || '', from = env.BROCHURE_FROM || DEFAULT_FROM;
  if (!apiKey) {
    log('brochure-request: email sending is not set up (RESEND_API_KEY)');
    await finish(false, null, 'Email sending is not set up yet.');
    return out('unavailable', { ref });
  }

  // A link to the private file that works for 7 days. The file name comes along so it saves with its own name.
  let link, expiresMs;
  try {
    const path = String(start.path).split('/').map(encodeURIComponent).join('/');
    const r = await db(`/storage/v1/object/sign/${BUCKET}/${path}`, { method: 'POST', body: JSON.stringify({ expiresIn: LINK_SECONDS }) });
    if (!r.ok) throw new Error(`signing failed (${r.status})`);
    const j = await r.json(), signed = j && (j.signedURL || j.signedUrl);
    if (typeof signed !== 'string' || !signed) throw new Error('no signed link');
    link = `${base}/storage/v1${signed.startsWith('/') ? '' : '/'}${signed}&download=${encodeURIComponent(start.file_name || 'Brochure.pdf')}`;
    expiresMs = now() + LINK_SECONDS * 1000;
  } catch (e) {
    log('brochure-request: ' + (e instanceof Error ? e.message : 'signing failed'));
    await finish(false, null, 'The brochure file could not be found or opened.');
    return out('failed', { ref });
  }

  const mail = buildEmail({ project: start.project_name || 'your chosen home', projectId: start.project_id || project, link,
    bytes: start.bytes, expiresMs, site: env.SITE_URL || DEFAULT_SITE });
  const ac = new AbortController(), timer = setTimeout(() => ac.abort(), TIMEOUT_MS);
  let res, text = '';
  try {
    res = await http(SEND_URL, {
      method: 'POST', signal: ac.signal,
      // The same attempt is never sent twice, even if this call is repeated
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', 'Idempotency-Key': `brochure-${delivery}` },
      body: JSON.stringify({ from, to: [email], subject: mail.subject, text: mail.text, html: mail.html,
        tags: [{ name: 'kind', value: 'brochure' }] }),
    });
    text = (await res.text()).slice(0, 2000);
  } catch (e) {
    clearTimeout(timer);
    // No answer: the email service may or may not have taken it, so the visitor is told it was not confirmed.
    await finish(false, null, ac.signal.aborted ? 'The email service did not answer in time.' : 'The email service could not be reached.');
    return out('failed', { ref });
  }
  clearTimeout(timer);
  if (!res.ok) {
    let why = `The email service refused it (${res.status}).`;
    try { const j = JSON.parse(text); if (j && typeof j.message === 'string') why = `The email service refused it (${res.status}): ${j.message.slice(0, 200)}`; } catch { /* keep the status */ }
    await finish(false, null, why);
    return out(res.status === 429 ? 'rate_limited' : 'failed', { ref });
  }
  let id = null;
  try { const j = JSON.parse(text); id = j && typeof j.id === 'string' ? j.id : null; } catch { /* sent; no id */ }
  await finish(true, id, null, new Date(expiresMs).toISOString());
  return out('sent', { ref });
}
