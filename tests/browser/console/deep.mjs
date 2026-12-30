// Deeper listing checks in real Chrome: media panel, builders, history, preview, Featured, Property page, Life Profile,
// Propose a change (Content Manager on a published home), and opening an enquiry. Usage: node deep.mjs <site-url> <shots-dir>
import { launch, openConsole, wait, clickable } from './harness.mjs';
import fs from 'node:fs';
const [site, out] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const results = [];
const check = (name, cond, extra = '') => results.push(`${cond ? 'ok  ' : 'FAIL'} ${name}${extra ? ' · ' + extra : ''}`);
const fill = (p, sel, v) => p.$eval(sel, (el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }, v);
const msg = p => p.$eval('#clmsg', e => e.hidden ? '' : e.textContent).catch(() => '');
const formMsg = p => p.$eval('#cdetail .lfx > .done', e => e.hidden ? '' : e.textContent).catch(() => '');
const openMenu = async (p, id) => { const s = await p.$(`tr[data-s*="${id}"] .rmenu summary`); await s.click(); await wait(250); };
const browser = await launch();
for (const width of [1440, 390]) {
  const tag = `${width}px`;
  const { p, log, errors, ctx, db } = await openConsole(browser, { site, hash: '#/console/listings', width });
  // Media panel
  await openMenu(p, 'p06'); await (await p.$('tr[data-s*="p06"] [data-media]')).click(); await wait(900);
  const media = await p.$eval('#cdetail', e => e.innerText).catch(() => '');
  check(`${tag} Photos and media opens for a listing`, /photo|brochure|floor plan/i.test(media), media.slice(0, 80).replace(/\s+/g, ' '));
  const fileInputs = await p.$$('#cdetail input[type=file]');
  check(`${tag} media panel has file pickers (photos, floor plans, brochure)`, fileInputs.length >= 1, `${fileInputs.length} pickers`);
  await p.screenshot({ path: `${out}/media-${width}.png` });
  // Builders
  // 30 Dec 2026: the builder list is Listings, Developers
  await p.evaluate(() => { location.hash = '#/console/builders'; }); await wait(900);
  check(`${tag} Developers list opens`, /Bulwark/.test(await p.$eval('#cbody', e => e.innerText)));
  await p.evaluate(() => { location.hash = '#/console/listings'; }); await wait(900);
  // History
  await openMenu(p, 'p08'); await (await p.$('tr[data-s*="p08"] [data-hist]')).click(); await wait(700);
  check(`${tag} History opens`, /History of Bulwark Highgrove/.test(await p.$eval('#cdetail', e => e.innerText)));
  // Edit p06: Featured with position and notes, Property page fields, Life Profile
  await (await p.$('tr[data-s*="p06"] [data-edit="p06"]')).click(); await wait(500);
  check(`${tag} a published home's form has Save changes only (no send)`, !(await p.$('#cdetail [data-send]')) && !!(await p.$('#cdetail button[type=submit]')));
  await p.$eval('#lf-featured', e => { if (!e.checked) e.click(); });
  await fill(p, '#lf-featured_order', '2');
  await fill(p, '#lf-selection_reason', 'QA reason'); await fill(p, '#lf-selection_compromise', 'QA compromise');
  await fill(p, '#lf-amenities', 'Clubhouse\nPool'); await fill(p, '#lf-specifications', 'Flooring: vitrified tiles'); await fill(p, '#lf-pin', '99, 77');
  await (await p.$('#cdetail button[type=submit]')).click(); await wait(500);
  check(`${tag} Property page: a map pin outside Karnataka is refused with a clear message`, /inside Karnataka/.test(await formMsg(p)), await formMsg(p));
  await fill(p, '#lf-pin', '13.035542, 77.597022');
  // Life Profile: tick a priority without a reason
  const firstTag = await p.$('#cdetail [data-tag]');
  await firstTag.evaluate(e => { if (!e.checked) e.click(); });
  await (await p.$('#cdetail button[type=submit]')).click(); await wait(400);
  check(`${tag} Life Profile: a ticked priority needs a reason`, /public reason/.test(await formMsg(p)), await formMsg(p));
  await p.$eval('#cdetail [data-priority] textarea', e => { e.value = 'QA public reason'; });
  await fill(p, '#life-unit', '3 BHK');
  await (await p.$('#cdetail button[type=submit]')).click(); await wait(900);
  const patch = log.filter(x => x.m === 'PATCH' && x.path === '/rest/v1/projects').pop();
  check(`${tag} Featured, notes, Property page and Life Profile are all saved`, !!patch && patch.body.featured === true && patch.body.featured_order === 2 && patch.body.selection_reason === 'QA reason'
    && patch.body.amenities.length === 2 && patch.body.map_lat === 13.035542 && patch.body.life_profile && patch.body.life_profile.unit === '3 BHK', patch ? Object.keys(patch.body).length + ' fields' : 'no save');
  check(`${tag} save says Changes saved`, /Changes saved/.test(await msg(p)), await msg(p));
  // Unpublish asks for a reason; Delist asks for a reason
  p.promptAnswer = '';
  await openMenu(p, 'p01'); await (await p.$('tr[data-s*="p01"] [data-ask="unpublish"]')).click(); await wait(500);
  check(`${tag} Unpublish without a reason is refused`, /reason is needed to unpublish/.test(await msg(p)) && db.projects.find(x => x.id === 'p01').listing_state === 'published', await msg(p));
  p.promptAnswer = 'QA delist';
  await openMenu(p, 'p01'); await (await p.$('tr[data-s*="p01"] [data-st="delisted"]')).click(); await wait(800);
  check(`${tag} Delist with a reason works`, db.projects.find(x => x.id === 'p01').listing_state === 'delisted', await msg(p));
  // Return for corrections asks what to fix
  p.promptAnswer = 'QA fix the price';
  await openMenu(p, 'qa-r1'); await (await p.$('tr[data-s*="qa-r1"] [data-ask="return"]')).click(); await wait(800);
  check(`${tag} Return for corrections works`, db.projects.find(x => x.id === 'qa-r1').listing_state === 'draft', await msg(p));
  check(`${tag} no page errors (listing details)`, !errors.length, errors.join(' | '));
  await ctx.close();
  // Content Manager proposes a change to a published home
  {
    const { p, log, errors, ctx } = await openConsole(browser, { site, hash: '#/console/listings', width, roles: ['listings_editor', 'member'] });
    const prop = await p.$('tr[data-s*="p06"] .ract > [data-prop="p06"]');
    check(`${tag} Content Manager: a published home shows Propose a change`, !!prop && await clickable(prop));
    await prop.click(); await wait(500);
    await (await p.$('#cdetail form button[type=submit]')).click(); await wait(300);
    check(`${tag} Propose a change with nothing changed is refused`, /Change at least one field/.test(await p.$eval('#cdetail .done', e => e.textContent)));
    await fill(p, '#pc-price_label', '₹1.7 Cr'); await fill(p, '#pc-reason', 'QA price update');
    await (await p.$('#cdetail form button[type=submit]')).click(); await wait(600);
    const ins = log.find(x => x.path === '/rest/v1/project_changes' && x.m === 'POST');
    check(`${tag} Propose a change is sent for approval`, !!ins && ins.body.proposed.price_label === '₹1.7 Cr' && /Sent for approval/.test(await p.$eval('#cdetail .done', e => e.textContent)));
    check(`${tag} no page errors (Content Manager change)`, !errors.length, errors.join(' | '));
    await ctx.close();
  }
}
await browser.close();
console.log(results.join('\n'));
fs.writeFileSync(`${out}/results.txt`, results.join('\n') + '\n');
