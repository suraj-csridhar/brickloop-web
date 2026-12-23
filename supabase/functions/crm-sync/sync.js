/* BL-025: send queued website enquiries to the Brickloop CRM.
   Reads the CRM outbox through two database functions that only the service role may call:
   claim_outbox (marks a batch Processing) and finish_outbox (records the result and the CRM lead id).
   Takes no input from the caller: whoever starts a run cannot choose what is sent or where. */
import { CRM_URL, TIMEOUT_MS, buildLead, classify, basicAuth } from './map.js';

export function serviceKey(env) {
  if (env.SUPABASE_SERVICE_ROLE_KEY) return env.SUPABASE_SERVICE_ROLE_KEY;
  try { const k = JSON.parse(env.SUPABASE_SECRET_KEYS || '{}'); return k.default || Object.values(k)[0] || ''; } catch { return ''; }
}

export async function runSync({ env, fetch: http = globalThis.fetch, batches = 3, batch = 10, timeoutMs = TIMEOUT_MS, log = () => {} }) {
  const user = env.LEADS_API_USER || '', pass = env.LEADS_API_PASSWORD || '';
  const base = String(env.SUPABASE_URL || '').replace(/\/+$/, ''), key = serviceKey(env);
  const rpc = async (name, args) => {
    const r = await http(`${base}/rest/v1/rpc/${name}`, {
      method: 'POST', headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, body: JSON.stringify(args),
    });
    if (!r.ok) throw new Error(`database call ${name} failed (${r.status})`);
    const t = await r.text();
    return t ? JSON.parse(t) : null;
  };
  /* QA 23 Dec (BL-QA-003): every run leaves a note of when it ran, whether the CRM login is set and what happened, so the
     console can show that the schedule is running and that sending can work. Best effort: a missing note never stops a run. */
  const note = async (configured, counts) => {
    if (!base || !key) return;
    try { await rpc('note_crm_sync_run', { configured, counts }); } catch { log('crm-sync: run note not saved'); }
  };
  // Without the CRM credentials nothing is claimed, so entries stay Pending until the secrets are set.
  if (!user || !pass) { await note(false, {}); return { configured: false, counts: {} }; }
  if (!base || !key) throw new Error('database settings missing');
  const auth = basicAuth(user, pass);
  const counts = { delivered: 0, retry: 0, failed: 0, uncertain: 0 };
  for (let i = 0; i < batches; i++) {
    const items = (await rpc('claim_outbox', { batch })) || [];
    for (const item of items) {
      const built = buildLead(item);
      let res;
      if (built.error) {
        res = { outcome: 'failed', reason: `Not sent: the enquiry is missing or has an invalid ${built.error.join(', ')}.` };
      } else {
        const ac = new AbortController(), timer = setTimeout(() => ac.abort(), timeoutMs);
        try {
          const r = await http(CRM_URL, {
            method: 'POST', signal: ac.signal,
            headers: { Authorization: auth, 'Content-Type': 'application/json', Accept: 'application/json' },
            body: JSON.stringify(built.lead),
          });
          const body = (await r.text()).slice(0, 4000);
          res = classify({ status: r.status, body });
        } catch (e) {
          res = classify({ error: e });
        } finally { clearTimeout(timer); }
      }
      counts[res.outcome] = (counts[res.outcome] || 0) + 1;
      // Item ids and outcomes only: no names, numbers or credentials in the function's logs.
      log(`outbox ${item.id}: ${res.outcome}`);
      await rpc('finish_outbox', { item: item.id, outcome: res.outcome, err: res.reason || null, crm_id: res.crmId || null });
    }
    if (items.length < batch) break;
  }
  await note(true, counts);
  return { configured: true, counts };
}
