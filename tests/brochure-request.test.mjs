// BL-030: the brochure email Edge Function, against stand-in database, storage and email replies.
// Usage: node --test tests/brochure-request.test.mjs   (no packages needed; nothing here reaches Supabase or sends email)
import test from 'node:test';
import assert from 'node:assert/strict';
import { handle, buildEmail, istDay, SEND_URL, LINK_SECONDS, DEFAULT_FROM } from '../supabase/functions/brochure-request/send.js';

const ENV = { SUPABASE_URL: 'https://db.example', SUPABASE_SERVICE_ROLE_KEY: 'service-key', RESEND_API_KEY: 're_test', BROCHURE_FROM: 'Brickloop <brochures@example.org>', SITE_URL: 'https://site.example/' };
const OK_START = { status: 'ok', ref: 'BL-AAAA1111', delivery: '11111111-1111-4111-8111-111111111111', path: 'p01/a b.pdf', file_name: 'Raintree brochure.pdf', bytes: 2400000, project_name: 'Raintree Court', project_id: 'p01' };
const NOW = Date.parse('2026-12-25T10:00:00Z');

// A stand-in for every outside call. Records each call; answers by address.
function world({ start = OK_START, sign = { status: 200, body: { signedURL: '/object/sign/listing-brochures/p01/a%20b.pdf?token=t' } }, send = { status: 200, body: { id: 'em_1' } }, user = null, sendThrows = false } = {}) {
  const calls = [];
  const reply = (status, body) => ({ ok: status >= 200 && status < 300, status, text: async () => JSON.stringify(body), json: async () => body });
  const fetch = async (url, init = {}) => {
    calls.push({ url, init, body: init.body ? JSON.parse(init.body) : null });
    if (url.endsWith('/rest/v1/rpc/brochure_request_start')) return reply(200, start);
    if (url.endsWith('/rest/v1/rpc/brochure_request_finish')) return reply(204, null);
    if (url.includes('/storage/v1/object/sign/')) return reply(sign.status, sign.body);
    if (url.endsWith('/auth/v1/user')) return user ? reply(200, user) : reply(401, { msg: 'bad token' });
    if (url === SEND_URL) { if (sendThrows) throw new Error('network'); return reply(send.status, send.body); }
    throw new Error('unexpected call ' + url);
  };
  return { calls, fetch, finish: () => calls.filter(c => c.url.endsWith('brochure_request_finish')).map(c => c.body), mails: () => calls.filter(c => c.url === SEND_URL) };
}
const run = (w, body = { project_id: 'p01', email: ' Buyer@Example.org ' }, headers = { 'x-forwarded-for': '203.0.113.9, 10.0.0.1' }, env = ENV) =>
  handle({ body, headers, env, fetch: w.fetch, now: () => NOW });

test('a guest gets one email with a 7-day link to the private file, and it is recorded as sent', async () => {
  const w = world();
  const r = await run(w);
  assert.deepEqual(r, { code: 200, body: { status: 'sent', ref: 'BL-AAAA1111' } });
  const start = w.calls[0];
  assert.equal(start.body.email, 'buyer@example.org');
  assert.equal(start.body.project, 'p01');
  assert.equal(start.body.uid, null);
  assert.match(start.body.ip_hash, /^[0-9a-f]{32}$/);
  assert.ok(!JSON.stringify(start.body).includes('203.0.113.9'), 'the network address itself is never stored');
  const sign = w.calls.find(c => c.url.includes('/sign/'));
  assert.equal(sign.url, 'https://db.example/storage/v1/object/sign/listing-brochures/p01/a%20b.pdf');
  assert.equal(sign.body.expiresIn, LINK_SECONDS);
  const [mail] = w.mails();
  assert.equal(w.mails().length, 1);
  assert.deepEqual(mail.body.to, ['buyer@example.org']);
  assert.equal(mail.body.from, ENV.BROCHURE_FROM);
  assert.equal(mail.body.subject, 'Brochure: Raintree Court');
  assert.equal(mail.init.headers['Idempotency-Key'], 'brochure-' + OK_START.delivery);
  assert.ok(mail.body.text.includes('https://db.example/storage/v1/object/sign/listing-brochures/p01/a%20b.pdf?token=t&download=Raintree%20brochure.pdf'));
  assert.ok(mail.body.text.includes('The link works until 1 Jan 2027.'));
  assert.ok(mail.body.text.includes('https://site.example/#home/p01'), 'points to the floor plans on the property page');
  assert.match(mail.body.text, /ask an advisor/);
  assert.doesNotMatch(mail.body.text, /available units|final price|guaranteed|offer/i);
  const [fin] = w.finish();
  assert.equal(fin.sent, true); assert.equal(fin.provider_id, 'em_1'); assert.equal(fin.link_expires, new Date(NOW + LINK_SECONDS * 1000).toISOString());
});

test('without a sender setting the email goes from info@brickloop.co.in', async () => {
  const w = world();
  const r = await run(w, undefined, undefined, { ...ENV, BROCHURE_FROM: '' });
  assert.equal(r.body.status, 'sent');
  assert.equal(DEFAULT_FROM, 'Brickloop <info@brickloop.co.in>');
  assert.equal(w.mails()[0].body.from, 'Brickloop <info@brickloop.co.in>');
});

test('the same address and day give the same network code; another day gives another', async () => {
  const a = world(), b = world();
  await run(a); await run(b);
  assert.equal(a.calls[0].body.ip_hash, b.calls[0].body.ip_hash);
  const c = world();
  await handle({ body: { project_id: 'p01', email: 'x@example.org' }, headers: { 'x-forwarded-for': '203.0.113.9' }, env: ENV, fetch: c.fetch, now: () => NOW + 864e5 });
  assert.notEqual(a.calls[0].body.ip_hash, c.calls[0].body.ip_hash);
});

test('a signed-in visitor is recorded with their account; a bad token is treated as a guest', async () => {
  const w = world({ user: { id: '22222222-2222-4222-8222-222222222222', email: 'b@example.org' } });
  await run(w, { project_id: 'p01', email: 'b@example.org' }, { authorization: 'Bearer aaa.bbb.ccc' });
  assert.equal(w.calls.find(c => c.url.endsWith('/auth/v1/user')).init.headers.Authorization, 'Bearer aaa.bbb.ccc');
  assert.equal(w.calls.find(c => c.url.endsWith('brochure_request_start')).body.uid, '22222222-2222-4222-8222-222222222222');
  const g = world();
  await run(g, { project_id: 'p01', email: 'b@example.org' }, { authorization: 'Bearer aaa.bbb.ccc' });
  assert.equal(g.calls.find(c => c.url.endsWith('brochure_request_start')).body.uid, null);
  const k = world();
  await run(k, { project_id: 'p01', email: 'b@example.org' }, { authorization: 'Bearer sb_publishable_x' });
  assert.ok(!k.calls.some(c => c.url.endsWith('/auth/v1/user')), 'the public key is not a sign-in');
});

test('answers from the database pass through without sending', async () => {
  for (const [st, code] of [['already_sent', 200], ['sending', 202], ['rate_limited', 429], ['no_brochure', 404], ['bad_email', 400]]) {
    const w = world({ start: { status: st, ref: 'BL-X' } });
    const r = await run(w);
    assert.equal(r.code, code, st); assert.equal(r.body.status, st);
    assert.equal(w.mails().length, 0, st + ' sends nothing');
  }
});

test('nothing is sent or recorded for a wrong address, a missing home or the hidden form field', async () => {
  for (const body of [{ project_id: 'p01', email: 'nope' }, { project_id: '', email: 'a@b.co' }, { email: 'a@b.co' }, null]) {
    const w = world(); const r = await run(w, body);
    assert.ok(['bad_email', 'bad_request'].includes(r.body.status)); assert.equal(w.calls.length, 0);
  }
  const w = world(); const r = await run(w, { project_id: 'p01', email: 'a@b.co', website: 'spam' });
  assert.equal(r.body.status, 'sent'); assert.equal(w.calls.length, 0);
});

test('without email settings the request is recorded as not sent, and the visitor is told so', async () => {
  const w = world();
  const r = await run(w, undefined, undefined, { ...ENV, RESEND_API_KEY: '' });
  assert.deepEqual(r, { code: 503, body: { status: 'unavailable', ref: 'BL-AAAA1111' } });
  assert.equal(w.mails().length, 0);
  assert.ok(!w.calls.some(c => c.url.includes('/sign/')), 'no link is made');
  assert.equal(w.finish()[0].sent, false);
  assert.match(w.finish()[0].err, /not set up/);
});

test('a refused, failed or silent email service is never reported as sent', async () => {
  const cases = [
    [{ send: { status: 422, body: { message: 'The from domain is not verified' } } }, 'failed', /not verified/],
    [{ send: { status: 500, body: {} } }, 'failed', /refused it \(500\)/],
    [{ send: { status: 429, body: { message: 'Too many' } } }, 'rate_limited', /429/],
    [{ sendThrows: true }, 'failed', /could not be reached/],
    [{ sign: { status: 404, body: { error: 'not found' } } }, 'failed', /could not be found/],
  ];
  for (const [opt, status, err] of cases) {
    const w = world(opt);
    const r = await run(w);
    assert.equal(r.body.status, status);
    assert.equal(r.body.ref, 'BL-AAAA1111');
    const [fin] = w.finish();
    assert.equal(fin.sent, false); assert.match(fin.err, err);
  }
});

test('the email escapes names and has a plain text part', () => {
  const m = buildEmail({ project: 'A <b>"Home"</b>', projectId: 'a b', link: 'https://db.example/x?t=1&download=y', bytes: 900000, expiresMs: NOW, site: 'https://site.example' });
  assert.ok(m.html.includes('A &lt;b&gt;&quot;Home&quot;&lt;/b&gt;'));
  assert.ok(m.html.includes('href="https://db.example/x?t=1&amp;download=y"'));
  assert.ok(m.text.includes('https://site.example/#home/a%20b'));
  assert.ok(m.text.includes('(PDF, 879 KB)'));
  assert.equal(istDay(Date.parse('2026-12-31T20:00:00Z')), '1 Jan 2027', 'the day is in India time');
});
