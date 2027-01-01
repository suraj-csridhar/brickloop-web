import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const source = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8');
async function boot(rows, legacy = false, noDetail = false) {
  const calls = [];
  const window = { BL_CONFIG: { url: 'https://invalid.example' } };
  const document = { createElement: () => ({}), getElementById: () => null,
    head: {appendChild() {}}, body: {appendChild() {}} };
  const fetch = async url => {
    // 1 Jan 2027: the homepage collections come from their own table; only the listing queries are counted here.
    if (url.includes('/homepage_collections?')) return {ok:true,json:async () => []};
    calls.push(url);
    if (legacy && url.includes('life_profile')) return {ok:false,status:400};
    if (noDetail && url.includes('amenities')) return {ok:false,status:400};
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
  // Newest query (1 Jan 2027 defect resolution: structured possession), then 1 Jan homepage collections, then 30 Dec development
  // and strengths, then Selection notes, property detail, featured order and Life Profile, then without the Selection notes,
  // then featured without detail (BL-020), then Life Profile alone, then plain browsing (BL-019).
  assert.equal(calls.length,8);
  assert.ok(calls[0].includes('possession_status') && calls[0].includes('display_location') && !calls[1].includes('possession_status'));
  assert.ok(calls[1].includes('homepage_collection') && calls[1].includes('property_subtype') && !calls[2].includes('homepage_collection'));
  assert.ok(calls[2].includes('development') && calls[2].includes('strengths') && !calls[3].includes('development'));
  assert.ok(calls[3].includes('selection_reason') && calls[3].includes('selection_compromise') && !calls[4].includes('selection_'));
  assert.ok(calls.every(url => url.includes('listing_state=eq.published')));
  assert.ok(!calls[7].includes('life_profile') && !calls[7].includes('featured') && !calls[7].includes('amenities'));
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
  assert.equal(old.calls.length, 6);
  assert.ok(old.calls[5].includes('featured') && !old.calls[5].includes('amenities'));
  assert.equal(old.listings.length, 1);
});

test('The Brickloop Selection notes reach the page trimmed, and are empty when missing', async () => {
  const real = { ...sample, is_sample:false, featured:true, selection_reason:'  Test reason. ', selection_compromise:'Test compromise.' };
  const [l] = (await boot([real])).listings;
  assert.equal(l.why, 'Test reason.'); assert.equal(l.compromise, 'Test compromise.');
  const [b] = (await boot([{ ...sample, is_sample:false, selection_reason:'  ' }])).listings;
  assert.equal(b.why, ''); assert.equal(b.compromise, '');
});

test('30 Dec 2026: development, strengths, ideal buyer and sizes reach the page; brochures never do', async () => {
  const real = { ...sample, is_sample:false, development:{ extent:' 7.5 acres ', towers:'', connectivity:['Hebbal metro, 2 km', ' ', 4], other:'x' },
    strengths:['Low density', '', 'Close to metro'], suits:' Families with school-age children ', carpet_sqft_min:1250, carpet_sqft_max:null, sources:['https://example.org', ''] };
  const { calls, listings:[l] } = await boot([real]);
  assert.ok(calls[0].includes('listing_media.kind=neq.brochure'), 'the public query leaves brochures out');
  assert.deepEqual(JSON.parse(JSON.stringify(l.devt)), { extent:'7.5 acres', connectivity:['Hebbal metro, 2 km'] });
  assert.deepEqual([...l.strengths], ['Low density', 'Close to metro']);
  assert.equal(l.suits, 'Families with school-age children');
  assert.deepEqual([...l.sqft], [1250, null]);
  assert.equal(l.sourceCount, 1);
  const [none] = (await boot([{ ...sample, is_sample:false }])).listings;
  assert.deepEqual(JSON.parse(JSON.stringify(none.devt)), {}); assert.equal(none.strengths.length, 0); assert.equal(none.suits, '');
});

test('1 Jan 2027: the homepage collection, launch classification, order and subtype reach the page; an older database leaves them empty', async () => {
  const real = { ...sample, is_sample:false, homepage_collection:'first_look', launch_classification:'eoi', collection_order:2, property_subtype:'row_villa' };
  const [l] = (await boot([real])).listings;
  assert.equal(l.coll, 'first_look'); assert.equal(l.launch, 'eoi'); assert.equal(l.corder, 2); assert.equal(l.subtype, 'row_villa');
  const [o] = (await boot([{ ...sample, is_sample:false }])).listings;
  assert.equal(o.coll, null); assert.equal(o.launch, null); assert.equal(o.corder, null); assert.equal(o.subtype, null);
  const [n] = (await boot([{ ...real, collection_order:null }])).listings;
  assert.equal(n.corder, null, 'no order is not order 0');
});
