/* 31 Dec 2026: "brochure-notify" emails the Brickloop team when a customer asks for a brochure that is not on the site.
   The database builds each email (recipient from settings.brochure_notify_email, subject and text) and queues it; this
   function only claims queued emails, sends them through Resend and records the result. It takes no input from the caller,
   so whoever starts a run cannot choose what is sent or to whom. Secret: RESEND_API_KEY. Optional: BROCHURE_FROM. */
export const RESEND_URL = 'https://api.resend.com/emails';
export const DEFAULT_FROM = 'Brickloop <info@brickloop.co.in>';

export function serviceKey(env) {
  if (env.SUPABASE_SERVICE_ROLE_KEY) return env.SUPABASE_SERVICE_ROLE_KEY;
  try { const k = JSON.parse(env.SUPABASE_SECRET_KEYS || '{}'); return k.default || Object.values(k)[0] || ''; } catch { return ''; }
}

// What a Resend reply means for one email.
export function classify({ status, error }) {
  if (error) return { outcome: 'retry', reason: 'Resend did not answer in time' };
  if (status >= 200 && status < 300) return { outcome: 'sent' };
  if (status === 401 || status === 403) return { outcome: 'retry', reason: `Resend refused the key or sender (${status})`, stop: true };
  if (status === 429 || status >= 500) return { outcome: 'retry', reason: `Resend busy or unavailable (${status})` };
  return { outcome: 'failed', reason: `Resend rejected the email (${status})` };
}

export async function runNotify({ env, fetch: http = globalThis.fetch, batch = 10, timeoutMs = 10000, log = () => {} }) {
  const base = String(env.SUPABASE_URL || '').replace(/\/+$/, ''), key = serviceKey(env);
  if (!base || !key) throw new Error('database settings missing');
  const rpc = async (name, args) => {
    const r = await http(`${base}/rest/v1/rpc/${name}`, {
      method: 'POST', headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, body: JSON.stringify(args),
    });
    if (!r.ok) throw new Error(`database call ${name} failed (${r.status})`);
    const t = await r.text();
    return t ? JSON.parse(t) : null;
  };
  const apiKey = env.RESEND_API_KEY || '';
  const from = env.BROCHURE_FROM || DEFAULT_FROM;
  const counts = { sent: 0, retry: 0, failed: 0 };
  // Without the key nothing is claimed: emails stay waiting and go out once the key is set.
  if (!apiKey) return { configured: false, counts };
  const items = (await rpc('claim_brochure_emails', { batch })) || [];
  let stop = false;
  for (const item of items) {
    if (stop) { await rpc('finish_brochure_email', { item: item.id, outcome: 'release', err: null }); continue; }
    const ac = new AbortController(), timer = setTimeout(() => ac.abort(), timeoutMs);
    let res;
    try {
      const r = await http(RESEND_URL, {
        method: 'POST', signal: ac.signal,
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from, to: [item.to_email], subject: item.subject, text: item.body }),
      });
      await r.text();
      res = classify({ status: r.status });
    } catch (e) {
      res = classify({ error: e });
    } finally { clearTimeout(timer); }
    counts[res.outcome] += 1;
    // Ids and outcomes only, and only when something went wrong (Suraj, 29 Dec: logs only for errors and warnings).
    if (res.outcome !== 'sent') log(`brochure email ${item.id}: ${res.outcome}`);
    await rpc('finish_brochure_email', { item: item.id, outcome: res.outcome, err: res.reason || null });
    if (res.stop) { stop = true; log('brochure-notify: Resend refused the key or sender; run stopped'); }
  }
  return { configured: true, counts };
}
