// Listing submission end to end in real Chrome: the row actions, Save and send for approval, Approve and publish, for each role, desktop and phone.
// Usage: node listings-flow.mjs <site-url> <shots-dir>
import { launch, openConsole, wait, clickable, fixtures } from './harness.mjs';
import fs from 'node:fs';
const [site, out] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const results = [];
const check = (name, cond, extra = '') => { results.push(`${cond ? 'ok  ' : 'FAIL'} ${name}${extra ? ' · ' + extra : ''}`); };
const browser = await launch();
const rowOf = (p, id) => p.$(`tr[data-s*="${id}"]`);
const visibleOnRow = async (p, id, sel) => { const row = await rowOf(p, id); const el = row && await row.$(`.ract > ${sel}`); return el && await clickable(el) ? el : null; };
const msg = p => p.$eval('#clmsg', e => e.hidden ? '' : e.textContent).catch(() => '');
const formMsg = p => p.$eval('#cdetail .lfx > .done', e => e.hidden ? '' : e.textContent).catch(() => '');
const fill = (p, sel, v) => p.$eval(sel, (el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }, v);
const pick = (p, sel, v) => p.$eval(sel, (el, v) => { el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); }, v);
const tick = (p, sel, on) => p.$eval(sel, (el, on) => { if (el.checked !== on) el.click(); }, on);

for (const width of [1440, 390]) {
  const tag = `${width}px`;
  // A. Super Admin: the next step sits on the row
  {
    const { p, log, errors, dialogs, db, ctx } = await openConsole(browser, { site, hash: '#/console/listings', width });
    await p.screenshot({ path: `${out}/listings-${width}.png` });
    check(`${tag} Super Admin: draft row shows Send for approval without opening a menu`, !!await visibleOnRow(p, 'p08', '[data-st="in_review"]'));
    check(`${tag} Super Admin: draft row shows Edit`, !!await visibleOnRow(p, 'p08', '[data-edit="p08"]'));
    check(`${tag} Super Admin: in-review row shows Approve and publish`, !!await visibleOnRow(p, 'qa-r1', '[data-st="published"]'));
    check(`${tag} Super Admin: delisted row shows Restore as draft`, !!await visibleOnRow(p, 'p07', '[data-st="draft"]'));
    // B. Edit Bulwark Highgrove (marked sample, as on the live database) and save and send in one step
    await (await visibleOnRow(p, 'p08', '[data-edit="p08"]')).click(); await wait(500);
    const sendBtn = await p.$('#cdetail [data-send]');
    check(`${tag} the edit form has Save and send for approval`, !!sendBtn && await clickable(sendBtn));
    await p.screenshot({ path: `${out}/edit-p08-${width}.png` });
    p.dialogAnswer = false; // first time: cancel the sample warning
    await sendBtn.click(); await wait(600);
    check(`${tag} cancelling the sample warning sends nothing`, !log.some(x => x.path.endsWith('transition_listing')) && /Untick/.test(await formMsg(p)), await formMsg(p));
    check(`${tag} the sample warning names the listing`, dialogs.some(d => /Bulwark Highgrove is marked/.test(d)));
    p.dialogAnswer = true;
    await (await p.$('#cdetail [data-send]')).click(); await wait(900);
    const t = log.filter(x => x.path.endsWith('transition_listing'));
    check(`${tag} Save and send: saves the draft then sends it for approval`, log.some(x => x.m === 'PATCH') && t.length === 1 && t[0].body.new_state === 'in_review', JSON.stringify(t.map(x => x.body)));
    check(`${tag} Save and send: the list says it was sent and what is next`, /Saved and sent for approval\. Approve and publish/.test(await msg(p)), await msg(p));
    check(`${tag} Save and send: the row is now Under review`, db.projects.find(x => x.id === 'p08').listing_state === 'in_review');
    // C. Approve and publish from the row
    const ap = await visibleOnRow(p, 'p08', '[data-st="published"]');
    check(`${tag} after sending, the row shows Approve and publish`, !!ap);
    if (ap) { await ap.click(); await wait(900); }
    check(`${tag} Approve and publish works from the row`, db.projects.find(x => x.id === 'p08').listing_state === 'published' && /Published/.test(await msg(p)), await msg(p));
    // D. New real listing with sources: Save and send
    await (await p.$('[data-new]')).click(); await wait(500);
    await fill(p, '#lf-name', 'QA Real Home'); await fill(p, '#lf-developer', 'Sample Developer'); await fill(p, '#lf-locality', 'Yelahanka');
    await pick(p, '#lf-micro_market', 'North Bengaluru'); await pick(p, '#lf-home_type', 'apartment'); await pick(p, '#lf-sales_stage', 'new_launch');
    await fill(p, '#lf-checked_on', '2026-12-28'); await fill(p, '#lf-sources', 'https://example.org/qa-real');
    // 30 Dec 2026: a real listing goes for approval only with its price range and configurations too
    await fill(p, '#lf-price_label', '₹1.1 Cr to ₹1.6 Cr'); await fill(p, '#lf-configuration', '2 and 3 BHK');
    await tick(p, '#lf-is_sample', false);
    const n0 = dialogs.length;
    await (await p.$('#cdetail [data-send]')).click(); await wait(900);
    const ins = log.find(x => x.m === 'POST' && x.path === '/rest/v1/projects');
    check(`${tag} new listing: inserted as a draft and sent for approval`, !!ins && ins.body.listing_state === 'draft' && db.projects.find(x => x.id === 'qa-real-home')?.listing_state === 'in_review', await msg(p));
    check(`${tag} new real listing: no sample warning`, dialogs.length === n0);
    // E. New real listing without a source: saved, not sent, reason given
    await (await p.$('[data-new]')).click(); await wait(500);
    await fill(p, '#lf-name', 'QA No Source'); await fill(p, '#lf-developer', 'Sample Developer'); await fill(p, '#lf-locality', 'Hebbal');
    await pick(p, '#lf-micro_market', 'North Bengaluru'); await pick(p, '#lf-home_type', 'apartment'); await pick(p, '#lf-sales_stage', 'under_construction');
    await tick(p, '#lf-is_sample', false);
    await (await p.$('#cdetail [data-send]')).click(); await wait(900);
    // 30 Dec 2026: the editor stops it before saving and names what is missing on which tab; Save draft keeps it as a draft
    check(`${tag} without a source: not sent, and the missing source and check are named by tab`, !db.projects.find(x => x.id === 'qa-no-source')
      && /before sending for approval[\s\S]*Media and documents Fill in Source references[\s\S]*Review and publish Fill in Last verified on/.test(await formMsg(p)), await formMsg(p));
    const badTabs = await p.$$eval('.ltabs [role=tab]', ts => ts.filter(t => !t.querySelector('.lt-err').hidden).map(t => t.dataset.tab));
    check(`${tag} without a source: the tabs with problems are marked`, badTabs.includes('media') && badTabs.includes('rev'), badTabs.join(','));
    await (await p.$('#cdetail button[type=submit]:not([data-send])')).click(); await wait(900);
    check(`${tag} without a source: Save draft keeps it as a draft`, db.projects.find(x => x.id === 'qa-no-source')?.listing_state === 'draft', await msg(p));
    // Save as draft still works and says what to do next
    await (await p.$('[data-new]')).click(); await wait(500);
    await fill(p, '#lf-name', 'QA Plain Draft'); await fill(p, '#lf-developer', 'Sample Developer'); await fill(p, '#lf-locality', 'Hebbal');
    await pick(p, '#lf-micro_market', 'North Bengaluru'); await pick(p, '#lf-home_type', 'apartment'); await pick(p, '#lf-sales_stage', 'under_construction');
    await (await p.$('#cdetail button[type=submit]:not([data-send])')).click(); await wait(900);
    check(`${tag} Save as draft: saved as a draft with the next step named`, db.projects.find(x => x.id === 'qa-plain-draft')?.listing_state === 'draft' && /Draft saved\. You can now add photos/.test(await msg(p)), await msg(p));
    // A missing required field is reported next to the buttons
    await (await p.$('[data-new]')).click(); await wait(500);
    await (await p.$('#cdetail [data-send]')).click(); await wait(400);
    check(`${tag} a missing field is named beside the buttons`, /Fill in Project name/.test(await formMsg(p)), await formMsg(p));
    check(`${tag} no page errors (Super Admin)`, !errors.length, errors.join(' | '));
    await ctx.close();
  }
  // G. Content Manager: sends for approval, cannot publish
  {
    const { p, log, errors, db, ctx } = await openConsole(browser, { site, hash: '#/console/listings', width, roles: ['listings_editor', 'member'] });
    check(`${tag} Content Manager: draft row shows Send for approval`, !!await visibleOnRow(p, 'p08', '[data-st="in_review"]'));
    check(`${tag} Content Manager: no Approve and publish anywhere`, !(await p.$('[data-st="published"]')));
    await (await visibleOnRow(p, 'p08', '[data-edit="p08"]')).click(); await wait(500);
    await (await p.$('#cdetail [data-send]')).click(); await wait(900);
    check(`${tag} Content Manager: Save and send works and says a Super Admin publishes`, db.projects.find(x => x.id === 'p08').listing_state === 'in_review' && /A Super Admin publishes it/.test(await msg(p)), await msg(p));
    check(`${tag} Content Manager: in-review row shows Take back to draft`, !!await visibleOnRow(p, 'p08', '[data-st="draft"]'));
    check(`${tag} no page errors (Content Manager)`, !errors.length, errors.join(' | '));
    await ctx.close();
  }
  // Sales has the same listing access as Content Manager (BL-028)
  {
    const { p, errors, ctx } = await openConsole(browser, { site, hash: '#/console/listings', width, roles: ['advisor', 'member'] });
    check(`${tag} Sales: Add project manually and Send for approval are there`, !!(await p.$('[data-new]')) && !!await visibleOnRow(p, 'p08', '[data-st="in_review"]'));
    check(`${tag} no page errors (Sales)`, !errors.length, errors.join(' | '));
    await ctx.close();
  }
}
await browser.close();
console.log(results.join('\n'));
fs.writeFileSync(`${out}/results.txt`, results.join('\n') + '\n');
process.exit(results.some(x => x.startsWith('FAIL')) ? 1 : 0);
