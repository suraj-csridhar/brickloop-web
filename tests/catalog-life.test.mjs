import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const source = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8');
async function boot(rows, legacy = false, config = {}) {
  const calls = [];
  const window = { BL_CONFIG: { url: 'https://invalid.example', ...config } };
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
test('BL-016R visitors never see published samples as inventory', async () => {
  const { calls, listings } = await boot([sample, {...sample, id:'p02'}]);
  assert.equal(listings.length, 0);
  // Every published real listing loads: the database query has no limit (the homepage shows six of them)
  assert.ok(calls.every(url => url.includes('listing_state=eq.published') && !/[?&]limit=/.test(url)));
});
test('Before migration the fallback query keeps browsing and the sample preview working', async () => {
  const { calls, listings } = await boot([sample], true, { showSamples:true });
  assert.equal(calls.length,2);
  assert.ok(calls.every(url => url.includes('listing_state=eq.published')));
  assert.ok(!calls[1].includes('life_profile'));
  assert.ok(listings[0].life.tags.time);
  const cleared = await boot([{...sample,life_profile:{}}], false, { showSamples:true });
  assert.equal(cleared.listings[0].life.tags,undefined);
});
