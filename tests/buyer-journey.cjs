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
w.HTMLDialogElement.prototype.close = function(){ this.open = false; this.dispatchEvent(new w.Event('close')) };
w.BL_CONFIG = {previewOnly:true, analytics:false};
w.BLDemoLead = async a => { sent.push(a); return 'QA123' };
for (const x of ['data','plates','possession','stories-core','lead','opinion','app','assess','pages','eoi','v5','discovery-core','discovery','clients']) w.eval(file(x+'.js'));
const $ = s => w.document.querySelector(s);
const click = s => { assert.ok($(s), s); $(s).click() };
const route = hash => new Promise(resolve => {
  w.addEventListener('hashchange',resolve,{once:true});
  w.location.hash = hash;
});
(async()=>{
  // More time in the Life Profile shows "Home before bedtime." and the time calculator in place (homepage, 23 Dec)
  click('[data-pri=time]');
  assert.match($('#life-profile .lp-story').textContent,/Home before bedtime\./);
  click('[data-lp=tool]');
  assert.equal($('#ls-calc').hidden,false);
  click('[data-lp=next]');
  await new Promise(r=>setTimeout(r,20));
  click('[data-ctx=commute]');
  await new Promise(r=>setTimeout(r,20));
  click('[data-lp=skip3]');
  assert.match($("#life-profile").textContent,/Raintree Court/);
  await route('#/yes-test');
  click('[data-start=quick]');
  for (const answer of ['yes','no','ns']) click('[data-yt='+answer+']');
  assert.match($('#yt').textContent,/2 questions to resolve/);
  // 24 Dec review: the YES Test's "Ask for a Decision Note" opens the question-first second opinion (opinion.js).
  // The YES Test's open questions are offered unticked and go only when ticked.
  click('#yt [data-lead]');
  const fm = () => $('dialog.sosheet .so-form'), go = () => fm().dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));
  fm().querySelector('input[value="price"]').checked = true; go();
  assert.equal(fm().elements.useYes.checked,false);
  fm().elements.useYes.checked = true; fm().elements.useYes.dispatchEvent(new w.Event('change',{bubbles:true}));
  if (!fm().querySelector('.so-home')) { fm().elements.none.checked = true; fm().elements.none.dispatchEvent(new w.Event('change',{bubbles:true})); }
  go();
  const ph = fm().elements.phone; ph.value='9999999999'; ph.dispatchEvent(new w.Event('input',{bubbles:true}));
  go();
  assert.equal(sent.length,0);
  fm().elements.consent.checked = true;
  go();
  await new Promise(r => setTimeout(r, 20));
  assert.match(sent[0].details.open_items,/YES Test/);
  $('dialog.sosheet [data-so=close]').click();
  await route('#/decision-note/mine');
  assert.equal(w.document.querySelectorAll('[data-revisit]').length,32);
  assert.equal($('#stories').hidden,true);
  console.log('Commute, checklist, consent and review passed');
})().catch(e=>{ console.error(e); process.exitCode=1 }).finally(()=>w.close());
