// Every console tab, for each role, at desktop, tablet and phone widths, in real Chrome.
// Checks: the tab opens from the sidebar (phone: from the menu), no page errors, no error text, nothing wider than the screen,
// every visible button can be clicked, the right tabs per role, and the Super Admin Delete asks before doing anything.
// Usage: node tabs-sweep.mjs <site-url> <shots-dir>
import { launch, openConsole, wait, clickable } from './harness.mjs';
import fs from 'node:fs';
const [site, out] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const results = [];
const check = (name, cond, extra = '') => results.push(`${cond ? 'ok  ' : 'FAIL'} ${name}${extra ? ' · ' + extra : ''}`);
const now = new Date().toISOString();
const extra = ({ path, json, out: o }) => {
  if (path === '/rest/v1/advisor_inbox') return o([
    { id: 'e1', item: 'e1', ref: 'BL-QA0001', kind: 'brief', status: 'received', full_name: 'QA Buyer', project_name: 'Raintree Court', project_id: 'p01', payload: { budget: '1-2 Cr' }, created_at: now, assigned_advisor: null, phone: '+910000000000', email: 'qa@example.org' },
    { id: 'e2', item: 'e2', ref: 'BL-QA0002', kind: 'eoi', status: 'registered', full_name: 'QA EOI', project_name: 'Basavanagudi Lane', project_id: 'p07', payload: {}, created_at: now, assigned_advisor: null }]);
  if (path === '/rest/v1/client_stories') return o([{ id: 1, byline: 'QA client', quote: 'QA quote', dilemma: 'd', advice: 'a', outcome: 'o', position: 1, state: 'review', permission: true, updated_at: now, photo_path: null, service: 'buying', project_id: null, given_on: '2026-12-01', featured: false, review_note: null }]);
  if (path === '/rest/v1/outbox') return o([{ id: 1, state: 'delivered', payload: { name: 'QA' }, enquiry_ref: 'BL-QA0001', crm_lead_id: 'L1', attempts: 1, last_error: null, last_attempt_at: now, created_at: now, delivered_at: now, reconciled_at: null }]);
  if (path === '/rest/v1/audit_log') return o([{ id: 1, at: now, actor: null, action: 'update', table_name: 'projects', row_id: 'p08', before: { listing_state: 'draft' }, after: { listing_state: 'draft', name: 'Bulwark Highgrove' } }]);
  if (path === '/rest/v1/market_areas') return o([{ id: 'qa-north', name: 'QA North', localities: ['Hebbal'], note: null, is_qa: true }]);
  if (path === '/rest/v1/rpc/admin_delete_preview') return json({ kind: 'listing', label: 'QA', counts: {}, flags: {}, crm: {}, files: [] });
  if (path === '/rest/v1/rpc/discovery_summary' || path === '/rest/v1/rpc/lifestyle_summary') return json({});
  return null;
};
// 30 Dec 2026: five modules (Overview, Listings, Enquiries, Content, Settings). Assessments and Life Profile visits are hidden.
const TABS = ['today', 'listings', 'builders', 'corridors', 'media', 'enquiries', 'requirements', 'opinions', 'brochures', 'clients', 'people', 'crm', 'audit'];
const TEAM_TABS = ['today', 'listings', 'builders', 'corridors', 'media', 'enquiries', 'requirements', 'opinions', 'brochures', 'clients'];
const ROLES = { 'Super Admin': ['admin', 'member'], 'Content Manager': ['listings_editor', 'member'], Sales: ['advisor', 'member'] };
const EXPECT = { 'Super Admin': TABS, 'Content Manager': TEAM_TABS, Sales: TEAM_TABS };
const browser = await launch();
for (const [roleName, roles] of Object.entries(ROLES)) {
  for (const width of [1440, 768, 390]) {
    const tag = `${roleName} ${width}px`;
    const { p, log, errors, dialogs, ctx } = await openConsole(browser, { site, width, roles, extra });
    const shown = await p.$$eval('.cs-nav a.cs-i', as => as.map(a => a.dataset.k));
    check(`${tag}: sidebar shows the right sections`, JSON.stringify(shown) === JSON.stringify(EXPECT[roleName]), shown.join(','));
    for (const k of shown) {
      if (width < 900) {
        const open = await p.$('[data-cs-open]');
        if (!open || !await clickable(open)) { check(`${tag} ${k}: phone menu button can be pressed`, false); continue; }
        await open.click(); await wait(350);
      }
      const link = await p.$(`.cs-nav a[data-k="${k}"]`);
      const can = link && await clickable(link);
      if (!can) { check(`${tag} ${k}: sidebar link can be pressed`, false); continue; }
      const e0 = errors.length;
      await link.click(); await wait(1300);
      const st = await p.evaluate(() => {
        const body = document.querySelector('#cbody');
        const text = body ? body.innerText : '';
        const vis = el => !!(el.offsetParent || el.getClientRects().length) && !el.closest('details:not([open]) > :not(summary)') && !el.closest('[hidden]');
        const btns = body ? [...body.querySelectorAll('button, a.lk, a.btn, summary')].filter(vis) : [];
        const blocked = [];
        for (const b of btns) {
          b.scrollIntoView({ block: 'center' });
          const r = b.getBoundingClientRect();
          if (!r.width || !r.height) continue;
          const t = document.elementFromPoint(Math.min(r.x + r.width / 2, innerWidth - 1), r.y + r.height / 2);
          // inside a sideways-scrolling table, a button past the right edge is reached by scrolling the table
          const wrap = b.closest('.ctable-wrap');
          if (wrap && r.x + r.width / 2 > wrap.getBoundingClientRect().right) continue;
          if (!t || !(t === b || b.contains(t))) blocked.push((b.innerText || b.getAttribute('aria-label') || b.tagName).trim().slice(0, 40) + ' under ' + (t ? t.tagName + '.' + t.className : 'nothing'));
        }
        window.scrollTo(0, 0);
        return { h1: (document.querySelector('.cpage h1') || {}).innerText, text: text.slice(0, 4000), wide: document.documentElement.scrollWidth - innerWidth, blocked, nbtn: btns.length, hash: location.hash };
      });
      const bad = /Something went wrong|could not be loaded|Still loading|is not a function|undefined|NaN|\[object Object\]/.exec(st.text);
      check(`${tag} ${k}: opens (${st.h1})`, st.hash.startsWith('#/console/' + k) && !!st.h1);
      check(`${tag} ${k}: no page errors`, errors.length === e0, errors.slice(e0).join(' | '));
      check(`${tag} ${k}: no error or broken text`, !bad, bad ? bad[0] + ' in: ' + st.text.slice(Math.max(0, bad.index - 60), bad.index + 40).replace(/\s+/g, ' ') : '');
      check(`${tag} ${k}: page is not wider than the screen`, st.wide <= 1, `${st.wide}px too wide`);
      check(`${tag} ${k}: all ${st.nbtn} visible buttons can be pressed`, !st.blocked.length, st.blocked.slice(0, 4).join('; '));
      await p.screenshot({ path: `${out}/${roleName.replace(/ /g, '')}-${width}-${k}.png` });
      // Super Admin: Delete asks first and Cancel does nothing
      if (roleName === 'Super Admin' && width === 1440) {
        // the first Delete in a row the filter shows (Customer requirements and Brochure requests start filtered)
        const del = (await p.evaluateHandle(() => [...document.querySelectorAll('#cbody [data-del]')].find(b => !b.closest('tr[hidden]')) || null)).asElement();
        if (del) {
          const menu = await del.evaluate(b => { const d = b.closest('details'); if (d) d.open = true; return !!d; });
          await wait(150);
          const n0 = log.filter(x => x.path.endsWith('/admin_delete')).length;
          if (!await clickable(del)) { check(`${tag} ${k}: Delete can be pressed`, false); continue; }
          await del.click(); await wait(600);
          const dlg = await p.$('.cdel-scrim');
          check(`${tag} ${k}: Delete opens a confirmation first${menu ? ' (from More actions)' : ''}`, !!dlg);
          if (dlg) { await (await p.$('.cdel [data-no]')).click(); await wait(300); }
          check(`${tag} ${k}: Cancel closes it and deletes nothing`, !(await p.$('.cdel-scrim')) && log.filter(x => x.path.endsWith('/admin_delete')).length === n0);
        }
      }
    }
    // the hidden sections stay closed by address too
    for (const k of [...TABS, 'discovery'].filter(t => !EXPECT[roleName].includes(t))) {
      await p.goto(site + '#/console/' + k, { waitUntil: 'networkidle0' }); await wait(900);
      const h = await p.$eval('.cpage h1', e => e.innerText).catch(() => '');
      check(`${tag}: typing the ${k} address does not open it`, !new RegExp({ people: 'People', crm: 'CRM', discovery: 'Life Profile', audit: 'Audit' }[k]).test(h), h);
    }
    await ctx.close();
  }
}
await browser.close();
console.log(results.filter(r => r.startsWith('FAIL')).join('\n'));
console.log(`${results.filter(r => r.startsWith('ok')).length} ok, ${results.filter(r => r.startsWith('FAIL')).length} failed`);
fs.writeFileSync(`${out}/results.txt`, results.join('\n') + '\n');
