// BL-030 Edge Function "brochure-request": emails a home's approved brochure to the address a visitor gives.
// Deploy with JWT verification off: guests use it, and the database applies the limits.
// Secret: RESEND_API_KEY, set in the Supabase dashboard, never in the repository. Optional: BROCHURE_FROM (the sender,
// default Brickloop <info@brickloop.co.in>) and SITE_URL. Without the key every request is recorded as not sent and the
// visitor is told the brochure could not be sent.
import { handle } from './send.js';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
};
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

const env = {
  get SUPABASE_URL() { return Deno.env.get('SUPABASE_URL') ?? ''; },
  get SUPABASE_SERVICE_ROLE_KEY() { return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''; },
  get SUPABASE_SECRET_KEYS() { return Deno.env.get('SUPABASE_SECRET_KEYS') ?? ''; },
  get RESEND_API_KEY() { return Deno.env.get('RESEND_API_KEY') ?? ''; },
  get BROCHURE_FROM() { return Deno.env.get('BROCHURE_FROM') ?? ''; },
  get SITE_URL() { return Deno.env.get('SITE_URL') ?? ''; },
};

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return json(405, { status: 'bad_request' });
  let body: unknown = null;
  try {
    const raw = await req.text();
    if (raw.length > 4000) return json(400, { status: 'bad_request' });
    body = JSON.parse(raw);
  } catch { return json(400, { status: 'bad_request' }); }
  const headers: Record<string, string> = {};
  req.headers.forEach((v, k) => { headers[k.toLowerCase()] = v; });
  try {
    const r = await handle({ body, headers, env, log: (m: string) => console.log(m) });
    return json(r.code, r.body);
  } catch (e) {
    console.error('brochure-request stopped:', e instanceof Error ? e.message : 'unknown error');
    return json(500, { status: 'error' });
  }
});
