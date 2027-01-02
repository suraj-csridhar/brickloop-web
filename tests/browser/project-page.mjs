// 2 Jan 2027: the project page after the Airbnb-style layout, at 320 to 1920px.
// Homes: the published listings as the live site serves them (read once from the public listings address, with the
// site's own publishable key), plus two test homes that are never published: one with very long text everywhere and
// one with no photos. Photos load from the live public storage so the screenshots show the real pictures. Nothing is
// written: every other database call is refused here, and no lead, visit or enquiry is sent.
// Checks at each width: no sideways scrolling, no text running out of its box, facts never squeezed into a sliver,
// no two facts overlapping, no render labels, the photos and title block side by side from 1024px, the enquiry card
// beside the sections from 1024px, body text in Figtree and headings in Newsreader.
// Usage: serve the repo (python3 -m http.server 8765), then
//   node tests/browser/project-page.mjs http://localhost:8765/index.html /tmp/shots [label]
// With label "before" it only takes the screenshots (the old page has none of the new parts to check).
// Needs puppeteer (PUPPETEER: path to puppeteer's index, or tests/browser/cdp.mjs, if puppeteer is not installed here).
const puppeteer = (await import(process.env.PUPPETEER || 'puppeteer')).default;
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const [site, out, label = 'after'] = process.argv.slice(2);
const checksOn = label !== 'before';
fs.mkdirSync(out, { recursive: true });
const WIDTHS = [320, 360, 375, 390, 414, 430, 768, 1024, 1280, 1440, 1920];
const SHOT_WIDTHS = [390, 1440];

// The site's own public settings: the database address and its publishable (browser) key
const cfg = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '../../config.js'), 'utf8');
const SB = /url:\s*'([^']+)'/.exec(cfg)[1], KEY = /key:\s*'([^']+)'/.exec(cfg)[1];
const COLS = 'id,name,developer,locality,micro_market,home_type,configuration,price_label,price_from_inr,construction_status,sales_stage,possession,is_sample,eoi_open,eoi_route,accepts_enquiries,rera_number,checked_on,suits,carpet_sqft_min,carpet_sqft_max,sources,created_at,possession_status,possession_date,possession_precision,possession_registered,possession_phases,display_location,rera_verified_on,developer_eoi_status,eoi_opens_on,eoi_closes_on,brochure_availability,layout_availability,research,homepage_collection,launch_classification,collection_order,property_subtype,development,strengths,selection_reason,selection_compromise,amenities,specifications,map_lat,map_lng,featured,featured_order,life_profile,listing_media(kind,path,thumb_path,caption,position,width,height,bytes,file_name)';
const res = await fetch(`${SB}/rest/v1/projects?listing_state=eq.published&listing_media.kind=neq.brochure&select=${COLS}&order=created_at.asc`, { headers: { apikey: KEY } });
if (!res.ok) throw new Error(`could not read the published listings: ${res.status}`);
const live = await res.json();
const sobha = live.find(x => x.id === 'sobha-oneworld') || live.find(x => (x.listing_media || []).length) || live[0];
const long = 'Supercalifragilisticexpialidocious '.repeat(3);
const projects = [...live,
  { ...sobha, id: 'test-long', name: 'Test Residences at the Very Long Project Name That Keeps Going Phase Two Extension', featured: false,
    locality: 'Old Madras Road near Hoskote beyond the toll plaza, marketed as Greater Whitefield East', micro_market: 'East Bengaluru',
    developer: 'A Developer With A Very Long Registered Company Name Private Limited',
    configuration: '1, 1.5, 2, 2.5, 3, 3.5 and 4 BHK with study, duplex penthouses and garden villas',
    rera_number: 'PRM/KA/RERA/1250/304/PR/080526/008634/0099887766/EXTENSION-NUMBER-TWO (Phase 1, Wings 1, 2 and 3)',
    selection_reason: (sobha.selection_reason || '') + ' ' + long + '\n\nA second paragraph after a blank line, which must read as its own paragraph.',
    suits: (sobha.suits || '') + ' ' + long, selection_compromise: (sobha.selection_compromise || '') + ' ' + long,
    development: { extent: '48 acres 15.32 guntas (Phase 1) plus 12 acres in the second phase, subject to approvals', towers: '14 wings across 6 towers and 2 more planned',
      floors: '45 to 46 with 3 basements and a podium', total_homes: '3,484 in Phase 1 and about 1,900 more later', density: '72 homes per acre',
      open_space: '80% claimed by developer; as per our research ~74.19% uncovered ground-level open area, with a long note ' + long,
      work_hubs: ['A long employment corridor line ' + long], connectivity: ['A long connectivity line ' + long], social: ['A long social line ' + long] },
    amenities: [...(sobha.amenities || []), 'An amenity with a very long name that should wrap inside its column ' + long],
    specifications: [...(sobha.specifications || []), '• A specification label that is longer than usual: and its long value ' + long],
    strengths: [...(sobha.strengths || []), 'A strength with a long line ' + long] },
  { ...sobha, id: 'test-nophoto', name: 'Test Home Without Photos', featured: false, listing_media: [], homepage_collection: null },
];
const IDS = [...live.map(x => x.id), 'test-long', 'test-nophoto'];

const errors = [], results = [];
const check = (name, cond, extra = '') => { if (checksOn) results.push([cond ? 'ok' : 'FAIL', name + (extra && !cond ? ' ' + extra : '')]); };
const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox'] });
async function pageAt(width, height) {
  const p = await browser.newPage();
  await p.setViewport({ width, height: height || (width < 760 ? 844 : 900), deviceScaleFactor: 1, isMobile: width < 760, hasTouch: width < 760 });
  await p.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  p.on('pageerror', e => errors.push(`${width}: ${e.message}`));
  await p.setRequestInterception(true);
  p.on('request', r => {
    const u = new URL(r.url());
    if (u.origin === new URL(site).origin) return r.continue();
    if (u.hostname.endsWith('supabase.co')) {
      const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS' };
      if (r.method() === 'OPTIONS') return r.respond({ status: 204, headers });
      if (r.method() !== 'GET') return r.respond({ status: 403, headers, contentType: 'application/json', body: '{"message":"test: nothing is sent"}' });
      if (u.pathname === '/rest/v1/projects') return r.respond({ status: 200, headers, contentType: 'application/json', body: JSON.stringify(projects) });
      if (u.pathname.startsWith('/storage/v1/object/public/listing-images/')) return r.continue();
      if (u.pathname.startsWith('/rest/v1/')) return r.respond({ status: 200, headers, contentType: 'application/json', body: '[]' });
      return r.respond({ status: 200, headers, contentType: 'application/json', body: '{}' });
    }
    if (u.hostname.endsWith('openstreetmap.org')) return r.respond({ status: 200, contentType: 'text/html', body: '<body style="margin:0;background:#e8e4da"></body>' });
    return r.abort();
  });
  return p;
}
const wait = ms => new Promise(r => setTimeout(r, ms));
const measure = p => p.evaluate(async () => {
  await document.fonts.ready;
  const v = document.getElementById('prop-view'), W = document.documentElement.clientWidth;
  const box = e => { if (!e) return null; const r = e.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom, w: r.width, h: r.height }; };
  // Text that runs out of its own box, or past the page edge
  const spill = [...v.querySelectorAll('.pd h1, .pd p, .pd dd, .pd dt, .pd h3, .pd li, .pd summary, .pd .btn')].filter(e => e.offsetParent !== null)
    .filter(e => e.scrollWidth > e.clientWidth + 1 || box(e).r > W + 1).map(e => `${e.tagName.toLowerCase()}.${e.className}: ${e.textContent.trim().slice(0, 40)}`);
  const cells = [...v.querySelectorAll('.pd-facts > div, .pd-hl > div')].filter(e => e.offsetParent !== null).map(box);
  const overlap = [];
  for (let i = 0; i < cells.length; i++) for (let j = i + 1; j < cells.length; j++) {
    const a = cells[i], b = cells[j];
    if (a.l < b.r - 1 && b.l < a.r - 1 && a.t < b.b - 1 && b.t < a.b - 1) overlap.push([i, j]);
  }
  const gal = v.querySelector('.pd-gal'), head = v.querySelector('.pd-head'), main = v.querySelector('.xp-main'), ask = v.querySelector('#p-ask');
  const font = e => e ? getComputedStyle(e).fontFamily : '';
  return {
    W, sw: document.scrollingElement.scrollWidth, spill, overlap, narrow: cells.filter(c => c.w < Math.min(150, W - 40)).length,
    hasNew: !!v.querySelector('.pd-top'), gal: box(gal), head: box(head), main: box(main), ask: box(ask),
    photos: v.querySelectorAll('.pd-gal button[data-ph]:not(.xg-all)').length, all: (v.querySelector('.xg-all') || {}).textContent || '',
    renderWords: /render/i.test((v.querySelector('.pd-top') || v).innerText) || !!v.querySelector('.mtag'),
    bodyFont: font(document.body), pFont: font(v.querySelector('.pd-loc')), h1Font: font(v.querySelector('h1')), h2Font: font(v.querySelector('.pd-sec .h-m')),
    figtree: document.fonts.check('16px Figtree'),
    paras: v.querySelectorAll('#p-why .pd-item p').length,
  };
});
async function fullShot(p, width, file) {
  const h = await p.evaluate(() => Math.min(document.scrollingElement.scrollHeight, 9000));
  await p.setViewport({ width, height: h, deviceScaleFactor: 1, isMobile: width < 760, hasTouch: width < 760 });
  await wait(400);
  await p.screenshot({ path: file });
}

for (const width of WIDTHS) {
  for (const id of IDS) {
    const tag = `${width} ${id}`;
    let p;
    try {
      p = await pageAt(width);
      await p.goto(site + '#home/' + id);
      await p.waitForSelector('#prop-view h1', { timeout: 20000 });
      await wait(900);
      if (SHOT_WIDTHS.includes(width)) await p.screenshot({ path: `${out}/${label}-project-${id}-${width}.png` });
      if (checksOn) {
        const m = await measure(p);
        const real = projects.find(x => x.id === id), n = (real.listing_media || []).filter(x => x.kind !== 'floor_plan').length;
        check(`${tag}: the new layout is there`, m.hasNew);
        check(`${tag}: no page overflow`, m.sw <= m.W, `${m.sw} > ${m.W}`);
        check(`${tag}: no text runs out of its box`, !m.spill.length, m.spill.slice(0, 4).join(' | '));
        check(`${tag}: no two facts overlap`, !m.overlap.length, JSON.stringify(m.overlap.slice(0, 3)));
        check(`${tag}: no fact squeezed narrower than 150px`, !m.narrow, String(m.narrow));
        check(`${tag}: no render label on the photos`, !m.renderWords);
        check(`${tag}: ${n ? 'photo grid shows' : 'no photo grid without photos'}`, n ? !!m.gal && m.gal.h > 100 && m.photos >= 1 : !m.gal, JSON.stringify(m.gal));
        if (n > 1) check(`${tag}: "Show all ${n} photos"`, m.all.trim() === `Show all ${n} photos`, m.all);
        if (width >= 1024 && n) check(`${tag}: title block beside the photos`, m.head.l >= m.gal.r - 1 && m.head.t < m.gal.b, JSON.stringify([m.gal, m.head]));
        if (width < 1024 && n) check(`${tag}: title block below the photos`, m.head.t >= m.gal.b - 1);
        if (width >= 1024) check(`${tag}: enquiry card beside the sections`, m.ask.l >= m.main.r - 1, JSON.stringify([m.main, m.ask]));
        else check(`${tag}: enquiry card below the sections`, m.ask.t >= m.main.b - 1);
        check(`${tag}: body text in Figtree`, /^"?Figtree/.test(m.bodyFont) && /^"?Figtree/.test(m.pFont) && m.figtree, `${m.bodyFont} / ${m.pFont} / loaded ${m.figtree}`);
        check(`${tag}: headings in Newsreader`, /^"?Newsreader/.test(m.h1Font) && /^"?Newsreader/.test(m.h2Font), `${m.h1Font} / ${m.h2Font}`);
        if (id === 'test-long') check(`${tag}: a blank line in a write-up starts a new paragraph`, m.paras >= 4, String(m.paras));
      }
      if (SHOT_WIDTHS.includes(width) && ['sobha-oneworld', 'brigade-autograph', 'test-long'].includes(id)) await fullShot(p, width, `${out}/${label}-project-${id}-${width}-full.png`);
    } catch (e) { results.push(['FAIL', `${tag}: ${String(e.message).split('\n')[0]}`]); } finally { if (p) await p.close(); }
  }
}

await browser.close();
for (const e of errors) results.push(['FAIL', 'page error ' + e]);
const fails = results.filter(r => r[0] === 'FAIL');
for (const r of results) console.log(r[0] + '  ' + r[1]);
console.log(`${results.length - fails.length} passed, ${fails.length} failed`);
fs.writeFileSync(`${out}/${label}-project-results.txt`, results.map(r => r.join('  ')).join('\n') + `\n${results.length - fails.length} passed, ${fails.length} failed\n`);
process.exitCode = fails.length ? 1 : 0;
