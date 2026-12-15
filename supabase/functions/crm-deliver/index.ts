// Sends queued leads from public.outbox to the Brickloop CRM.
// Runs on a schedule. Sends nothing unless CRM_ENABLED is "true" and the CRM secrets are set,
// and the admin console has switched delivery on (rows stay 'held' until then).
//
// Secrets (set in Supabase > Edge Functions > Secrets, never in this repo):
//   CRM_ENABLED, CRM_USERNAME, CRM_PASSWORD, CRON_SECRET
// Provided by Supabase automatically: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY

const CRM_ENDPOINT = "https://crm.brickloop.co.in/api/public/leads";
const CRM_TIMEOUT_MS = 12_000;

const env = (k: string) => Deno.env.get(k) ?? "";

async function rpc(name: string, body: unknown) {
  const res = await fetch(`${env("SUPABASE_URL")}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: env("SUPABASE_SERVICE_ROLE_KEY"),
      Authorization: `Bearer ${env("SUPABASE_SERVICE_ROLE_KEY")}`,
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${name} failed with ${res.status}`);
  return res.status === 204 ? null : res.json();
}

type Row = { id: number; idempotency_key: string; payload: Record<string, string> };

async function deliver(row: Row): Promise<[string, string | null]> {
  const p = row.payload;
  const body = {
    lead_name: p.lead_name ?? "",
    phone: p.phone ?? "",
    email: p.email ?? "",
    property_interest: p.property_interest ?? "",
    budget: "",
    preferred_location: p.project ?? "",
    notes: `${p.notes ?? ""} | Preferred contact: ${p.preferred_contact ?? ""}`.slice(0, 1800),
    lead_source: "Brickloop Website",
  };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), CRM_TIMEOUT_MS);
  try {
    const res = await fetch(CRM_ENDPOINT, {
      method: "POST",
      redirect: "error",
      signal: ctrl.signal,
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        "Idempotency-Key": row.idempotency_key,
        Authorization: "Basic " + btoa(`${env("CRM_USERNAME")}:${env("CRM_PASSWORD")}`),
      },
      body: JSON.stringify(body),
    });
    await res.body?.cancel();
    if (res.status >= 200 && res.status < 300 && res.status !== 202) return ["delivered", null];
    if (res.status === 202) return ["uncertain", "CRM accepted but did not confirm"];
    if (res.status === 408 || res.status === 429 || res.status >= 500) return ["retry", `CRM ${res.status}`];
    return ["failed", `CRM ${res.status}`];
  } catch (e) {
    // A timeout may mean the CRM created the lead and the reply was lost, so an admin checks first.
    if (e instanceof DOMException && e.name === "AbortError") return ["uncertain", "CRM timed out"];
    return ["retry", "Could not reach the CRM"];
  } finally {
    clearTimeout(timer);
  }
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  const secret = env("CRON_SECRET");
  if (!secret || req.headers.get("x-cron-secret") !== secret) return new Response("Forbidden", { status: 403 });
  if (env("CRM_ENABLED") !== "true" || !env("CRM_USERNAME") || !env("CRM_PASSWORD")) {
    return Response.json({ sent: 0, note: "CRM delivery is switched off" }, { status: 503 });
  }
  const rows = (await rpc("claim_outbox", { batch: 10 })) as Row[];
  const results: Record<string, number> = {};
  for (const row of rows) {
    const [outcome, err] = await deliver(row);
    await rpc("finish_outbox", { item: row.id, outcome, err });
    results[outcome] = (results[outcome] ?? 0) + 1;
  }
  return Response.json({ claimed: rows.length, results });
});
