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
  // Newest query (30 Dec development and strengths), then Selection notes, property detail, featured order and Life Profile,
  // then without the Selection notes, then featured without detail (BL-020), then Life Profile alone, then plain browsing (BL-019).
  assert.equal(calls.length,6);
  assert.ok(calls[0].includes('development') && calls[0].includes('strengths') && !calls[1].includes('development'));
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
