import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const source = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8');
async function boot(rows, legacy = false) {
  const calls = [];
  const window = { BL_CONFIG: { url: 'https://invalid.example' } };
  const document = { createElement: () => ({}), getElementById: () => null,
    head: {appendChild() {}}, body: {appendChild() {}} };
  const fetch = async url => {
    calls.push(url);
    if (legacy && url.includes('life_profile')) return {ok:false,status:400};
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
  // Newest query (featured order and Life Profile), then Life Profile alone, then plain browsing (BL-019).
  assert.equal(calls.length,3);
  assert.ok(calls.every(url => url.includes('listing_state=eq.published')));
  assert.ok(!calls[2].includes('life_profile') && !calls[2].includes('featured'));
  assert.ok(listings[0].life.tags.time);
  const cleared = await boot([{...sample,life_profile:{}}]);
  assert.equal(cleared.listings[0].life.tags,undefined);
});
