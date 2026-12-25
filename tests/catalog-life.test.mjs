import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const source = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8');
async function boot(rows, legacy = false, noDetail = false, noPoss = false) {
  const calls = [];
  const window = { BL_CONFIG: { url: 'https://invalid.example' } };
  const document = { createElement: () => ({}), getElementById: () => null,
    head: {appendChild() {}}, body: {appendChild() {}} };
  const fetch = async url => {
    calls.push(url);
    if (legacy && url.includes('life_profile')) return {ok:false,status:400};
    if (noDetail && url.includes('amenities')) return {ok:false,status:400};
    if (noPoss && url.includes('possession_status')) return {ok:false,status:400};
    return {ok:true,json:async () => rows};
  };
  runInNewContext(source('data.js') + '\n' + source('boot.js'), {
    window, document, fetch, location:{search:'',hash:''}, setTimeout, clearTimeout,
    AbortController, addEventListener() {}
  });
  await new Promise(resolve => setImmediate(resolve));
  return { calls, listings:window.BL.listings };
}
const sample = { id:'p01', name:'Raintree Court', configuration:'2, 3 and 4 BHK', is_sample:true };
test('Published real projects replace samples and never inherit fictional advisor notes', async () => {
  const real = { ...sample, is_sample:false };
  const { listings } = await boot([real, {...sample,id:'p02'}]);
  assert.equal(listings.length,1);
  assert.equal(listings[0].life,null);
  const profile = {unit:'3 BHK'};
  assert.equal((await boot([{...real, life_profile:profile}])).listings[0].life,profile);
});
test('Before migration the fallback query keeps browsing and the sample preview working', async () => {
  const { calls, listings } = await boot([sample], true);
  // Newest query (possession status, Selection notes, property detail, featured order and Life Profile), then without the possession
  // status (BL-030), then without the Selection notes, then featured without detail (BL-020), then Life Profile alone, then plain browsing (BL-019).
  assert.equal(calls.length,6);
  assert.ok(calls[0].includes('possession_status') && !calls[1].includes('possession_status'));
  assert.ok(calls[1].includes('selection_reason') && calls[1].includes('selection_compromise') && !calls[2].includes('selection_'));
  assert.ok(calls.every(url => url.includes('listing_state=eq.published')));
  assert.ok(!calls[5].includes('life_profile') && !calls[5].includes('featured') && !calls[5].includes('amenities'));
  assert.ok(listings[0].life.tags.time);
  const cleared = await boot([{...sample,life_profile:{}}]);
  assert.equal(cleared.listings[0].life.tags,undefined);
});

test('BL-020 property detail fields reach the page, and an older database still lists homes in featured order', async () => {
  const real = { ...sample, is_sample:false, amenities:['Clubhouse', ' ', 3], specifications:['Flooring: vitrified tiles'],
    map_lat:13.035542, map_lng:77.597022, price_from_inr:16000000, price_label:null, construction_status:'' };
  const [l] = (await boot([real])).listings;
  assert.deepEqual([...l.amenities], ['Clubhouse']);
  assert.deepEqual([...l.specs], ['Flooring: vitrified tiles']);
  assert.deepEqual([...l.pin], [13.035542, 77.597022]);
  assert.equal(l.priceFrom, 16000000);
  assert.equal(l.priceKnown, false);
  assert.equal(l.statusKnown, false);
  const none = (await boot([{ ...sample, is_sample:false }])).listings[0];
  assert.equal(none.amenities.length + none.specs.length, 0);
  assert.equal(none.pin, null);
  const old = await boot([sample], false, true);
  assert.equal(old.calls.length, 4);
  assert.ok(old.calls[3].includes('featured') && !old.calls[3].includes('amenities'));
  assert.equal(old.listings.length, 1);
});

test('The Brickloop Selection notes reach the page trimmed, and are empty when missing', async () => {
  const real = { ...sample, is_sample:false, featured:true, selection_reason:'  Test reason. ', selection_compromise:'Test compromise.' };
  const [l] = (await boot([real])).listings;
  assert.equal(l.why, 'Test reason.'); assert.equal(l.compromise, 'Test compromise.');
  const [b] = (await boot([{ ...sample, is_sample:false, selection_reason:'  ' }])).listings;
  assert.equal(b.why, ''); assert.equal(b.compromise, '');
});

test('BL-030 the possession status reaches the page; an older database leaves it for the strict reading of the old text', async () => {
  const real = { ...sample, is_sample:false, possession:'Occupancy certificate received', possession_status:'expected', possession_year:2029, possession_month:null, possession_quarter:4 };
  const [l] = (await boot([real])).listings;
  assert.equal(l.possStatus, 'expected'); assert.equal(l.possYear, 2029); assert.equal(l.possQuarter, 4); assert.equal(l.possMonth, null);
  const [n] = (await boot([{ ...real, possession_status:null, possession_year:null, possession_quarter:null }])).listings;
  assert.equal(n.possStatus, null, 'no status stays no status');
  const old = await boot([{ ...sample, is_sample:false, possession:'Possession Dec 2028' }], false, false, true);
  assert.ok(old.calls[0].includes('possession_status') && !old.calls[1].includes('possession_status'));
  assert.ok(!('possStatus' in old.listings[0]), 'an older database gives no status, so the page reads the old text strictly');
  // A bundled sample keeps its own status when the database has none to give
  const s2 = (await boot([{ ...sample, id:'p02', name:'Cubbon Row', configuration:'4 BHK row villas' }], false, false, true)).listings[0];
  assert.equal(s2.possStatus, 'ready');
});
