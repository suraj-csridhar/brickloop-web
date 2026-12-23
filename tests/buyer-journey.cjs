const { JSDOM } = require('jsdom');
const assert = require('node:assert/strict');
const file = name => require('fs').readFileSync(name, 'utf8');
const {window:w} = new JSDOM(file('index.html'), {
  url:'https://example.org/', pretendToBeVisual:true, runScripts:'outside-only'
});
const sent = [];
w.matchMedia = () => ({matches:true, addEventListener(){}});
w.ResizeObserver = class { observe(){} };
w.scrollTo = w.HTMLElement.prototype.scrollIntoView = () => {};
w.HTMLDialogElement.prototype.showModal = function(){ this.open = true };
w.HTMLDialogElement.prototype.close = function(){ this.open = false };
w.BL_CONFIG = {previewOnly:true, analytics:false};
w.BLDemoLead = async a => { sent.push(a); return 'QA123' };
for (const x of ['data','plates','stories-core','stories','review-core','lead','saved','app','assess','pages','eoi','v5','discovery-core','discovery','clients']) w.eval(file(x+'.js'));
const $ = s => w.document.querySelector(s);
const click = s => { assert.ok($(s), s); $(s).click() };
const route = hash => new Promise(resolve => {
  w.addEventListener('hashchange',resolve,{once:true});
  w.location.hash = hash;
});
(async()=>{
  click('[data-story=time][data-ls=cta]');
  click('[data-ls=commute-homes]');
  assert.match($("#life-profile").textContent,/Raintree Court/);
  await route('#/yes-test');
  click('[data-start=quick]');
  for (const answer of ['yes','no','ns']) click('[data-yt='+answer+']');
  // Sections 7 to 10: the most important open question comes first, with visit and payment readiness apart
  assert.match($('#yt').textContent,/Settle this first/);
  assert.match($('#yt').textContent,/Visit readiness/); assert.match($('#yt').textContent,/Payment readiness/);
  // Sharing shows what would be shared, and the answers go only when the box is ticked
  click('#yt [data-ytshare]');
  assert.match($('#ytShare').textContent,/What we would share/);
  $('#ytShareOk').checked = true;
  click('#yt [data-ytsend]');
  const form = $('.lsheet form'), f = form.elements;
  f.contact.value='9999999999'; f.contact.dispatchEvent(new w.Event('input',{bubbles:true}));
  const submit = () => form.dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));
  submit();
  assert.equal(sent.length,0);
  assert.equal(f.includeChecks.checked,true);
  f.consent.checked = true;
  submit();
  await new Promise(r=>setTimeout(r,10));
  assert.match(sent[0].details.open_items,/YES Test/);
  await route('#/decision-note/mine');
  assert.equal(w.document.querySelectorAll('[data-revisit]').length,32);
  assert.equal($('#stories').hidden,true);
  console.log('Commute, checklist, consent and review passed');
})().catch(e=>{ console.error(e); process.exitCode=1 }).finally(()=>w.close());
