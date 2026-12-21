// BL-025 Edge Function "crm-sync": sends queued website enquiries to the Brickloop CRM (see docs/BL-025-crm-integration.md).
// Deploy with JWT verification off: it takes no input, and the website starts it right after an enquiry is saved.
// Secrets: LEADS_API_USER and LEADS_API_PASSWORD (set in the Supabase dashboard, never in the repository).
import { runSync } from './sync.js';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
};
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

const env = {
  get LEADS_API_USER() { return Deno.env.get('LEADS_API_USER') ?? ''; },
  get LEADS_API_PASSWORD() { return Deno.env.get('LEADS_API_PASSWORD') ?? ''; },
  get SUPABASE_URL() { return Deno.env.get('SUPABASE_URL') ?? ''; },
  get SUPABASE_SERVICE_ROLE_KEY() { return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''; },
  get SUPABASE_SECRET_KEYS() { return Deno.env.get('SUPABASE_SECRET_KEYS') ?? ''; },
};

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return json(405, { ok: false });
  try {
    const r = await runSync({ env, log: (m: string) => console.log(m) });
    if (!r.configured) { console.log('crm-sync: CRM secrets are not set; nothing sent'); return json(503, { ok: false, error: 'not configured' }); }
    return json(200, { ok: true });
  } catch (e) {
    console.error('crm-sync stopped:', e instanceof Error ? e.message : 'unknown error');
    return json(500, { ok: false });
  }
});
