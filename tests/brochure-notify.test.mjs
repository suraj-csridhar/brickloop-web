// 31 Dec 2026: the brochure-notify Edge Function's sending logic, with fake database and Resend replies. No network.
// Usage: node --test tests/brochure-notify.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { runNotify, classify, DEFAULT_FROM, RESEND_URL } from '../supabase/functions/brochure-notify/send.js';

const env = { SUPABASE_URL: 'https://db.test', SUPABASE_SERVICE_ROLE_KEY: 'svc', RESEND_API_KEY: 're_test' };
const fake = (queue, resend) => {
  const calls = [];
  const http = async (url, opt) => {
    const body = JSON.parse(opt.body || '{}');
    calls.push({ url, body, headers: opt.headers });
    if (url.endsWith('/rpc/claim_brochure_emails')) return new Response(JSON.stringify(queue.splice(0)), { status: 200 });
    if (url.endsWith('/rpc/finish_brochure_email')) return new Response(null, { status: 204 });
    if (url === RESEND_URL) return resend(body);
    throw new Error('unexpected ' + url);
  };
  return { http, calls };
};
const item = (id, to = 'hoysalasbengaluru@gmail.com') => ({ id, to_email: to, subject: 'Brochure request: X (BL-1)', body: 'Name: A' });

test('without RESEND_API_KEY nothing is claimed or sent', async () => {
  const { http, calls } = fake([item(1)], () => new Response('{}'));
  const r = await runNotify({ env: { ...env, RESEND_API_KEY: '' }, fetch: http });
  assert.equal(r.configured, false);
  assert.equal(calls.length, 0);
});

test('each claimed email goes to Resend from info@brickloop.co.in, to the queued address only, and is marked sent', async () => {
  const { http, calls } = fake([item(1), item(2)], () => new Response('{"id":"x"}', { status: 200 }));
  const r = await runNotify({ env, fetch: http });
  assert.deepEqual(r.counts, { sent: 2, retry: 0, failed: 0 });
  const sends = calls.filter(c => c.url === RESEND_URL);
  assert.equal(sends.length, 2);
  assert.equal(sends[0].body.from, DEFAULT_FROM);
  assert.equal(DEFAULT_FROM, 'Brickloop <info@brickloop.co.in>');
  assert.deepEqual(sends[0].body.to, ['hoysalasbengaluru@gmail.com']);
  assert.equal(sends[0].headers.Authorization, 'Bearer re_test');
  assert.deepEqual(calls.filter(c => c.url.endsWith('finish_brochure_email')).map(c => c.body.outcome), ['sent', 'sent']);
});

test('a refused key stops the run and hands the rest back untouched', async () => {
  const { http, calls } = fake([item(1), item(2)], () => new Response('{}', { status: 403 }));
  await runNotify({ env, fetch: http });
  assert.deepEqual(calls.filter(c => c.url.endsWith('finish_brochure_email')).map(c => c.body.outcome), ['retry', 'release']);
  assert.equal(calls.filter(c => c.url === RESEND_URL).length, 1);
});

test('Resend replies map to sent, retry or failed', () => {
  assert.equal(classify({ status: 200 }).outcome, 'sent');
  assert.equal(classify({ status: 429 }).outcome, 'retry');
  assert.equal(classify({ status: 503 }).outcome, 'retry');
  assert.equal(classify({ status: 422 }).outcome, 'failed');
  assert.equal(classify({ error: new Error('timeout') }).outcome, 'retry');
});
