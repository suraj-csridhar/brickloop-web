// Edge Function "brochure-notify" (31 Dec 2026): emails the team about each brochure request. See send.js and
// supabase/migrations/20261231040000_brochure_notify.sql. Deploy with JWT verification off: it takes no input.
// Secret: RESEND_API_KEY (set in the Supabase dashboard, never in the repository). Optional: BROCHURE_FROM.
import { runNotify } from './send.js';

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const env = {
  get RESEND_API_KEY() { return Deno.env.get('RESEND_API_KEY') ?? ''; },
  get BROCHURE_FROM() { return Deno.env.get('BROCHURE_FROM') ?? ''; },
  get SUPABASE_URL() { return Deno.env.get('SUPABASE_URL') ?? ''; },
  get SUPABASE_SERVICE_ROLE_KEY() { return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''; },
  get SUPABASE_SECRET_KEYS() { return Deno.env.get('SUPABASE_SECRET_KEYS') ?? ''; },
};

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return json(405, { ok: false });
  try {
    const r = await runNotify({ env, log: (m: string) => console.log(m) });
    if (!r.configured) { console.log('brochure-notify: RESEND_API_KEY is not set; nothing sent'); return json(503, { ok: false, error: 'not configured' }); }
    return json(200, { ok: true });
  } catch (e) {
    console.error('brochure-notify stopped:', e instanceof Error ? e.message : 'unknown error');
    return json(500, { ok: false });
  }
});
