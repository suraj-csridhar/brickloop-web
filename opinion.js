/* Brickloop second opinion, question first (24 Dec 2026 review, sections 6 and 10).
   1. The homepage Decision Note example, drawn from BL.decisionExample (data.js), the same source as #/decision-note.
   2. The second-opinion request: what the buyer is unsure about, then which homes, then where to reply.
      Every second-opinion action opens it over the page it came from (focus goes back to that action on close);
      #/brief/second_opinion shows it as a page, for direct links. No sign-in is needed.
   Privacy: answers stay in this tab (sessionStorage) until the buyer sends them or discards them. Nothing is sent to
   Brickloop, the CRM or analytics before "Request my second opinion", and nothing personal goes into the address.
   One request is saved through submit_lead, the same call every website enquiry uses. The fictional example's homes and
   amounts are never put into a request: only homes the buyer picks or types are sent. */
(() => {
  const esc = t => String(t == null ? '' : t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const reduce = () => window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const listings = () => ((window.BL && window.BL.listings) || []).filter(l => l && l.id && l.name);
  const byId = id => listings().find(l => l.id === id) || null;

  /* ================= 1. The homepage example ================= */
  function drawExample() {
    const box = $('#dnExample'), X = window.BL && window.BL.decisionExample;
    if (!box || !X) return;
    box.innerHTML = `
      <div class="dn-head">
        <p class="eyebrow dk">${esc(X.label)}</p>
        <h3 class="dn-rec" id="dn-ex-h">${esc(X.recommendation)}</h3>
        <p class="dn-brief">${esc(X.brief)}</p>
      </div>
      <dl class="dn-homes">${X.homes.map(h => `<div><dt>${esc(h.name)} <span>·</span> ${esc(h.price)}</dt><dd>${esc(h.note)}</dd></div>`).join('')}</dl>
      <div class="dn-change"><p class="dn-q">${esc(X.changeQ)}</p><p>${esc(X.change)}</p></div>
      <div class="dn-acts">
        <a class="lk" href="#/decision-note">Read the full Decision Note</a>
        <a class="btn" href="#/brief/second_opinion" data-lead="second_opinion" data-src="home-example">Get a second opinion</a>
      </div>`;
  }

  /* ================= 2. The request ================= */
  const CONCERNS = [
    ['price', 'Is the price justified?'],
    ['developer', 'Can I rely on the developer?'],
    ['location', 'Does the location work for me?'],
    ['wait', 'Should I wait?'],
    ['choose', 'Which shortlisted home should I choose?'],
    ['other', 'Something else'],
  ];
  const concernName = k => (CONCERNS.find(c => c[0] === k) || [k, k])[1];
  // One optional follow-up, from the first concern (in the order above) that has one
  const FOLLOW = {
    price: { q: 'quote_excludes', label: 'What does your quote leave out?', hint: 'For example parking, GST or a clubhouse charge. Leave it blank if you are not sure.' },
    location: { q: 'daily_journey', label: 'Which daily journey matters most?', hint: 'For example the school run or the drive to work, and roughly where to.' },
    wait: { q: 'decide_by', label: 'When do you need to decide?', opts: ['Within a week', 'Within a month', 'In 1 to 3 months', 'No fixed date'] },
  };
  const followFor = cs => { const k = CONCERNS.map(c => c[0]).find(k => cs.includes(k) && FOLLOW[k]); return k ? FOLLOW[k] : null; };
  const SOURCES = ['hero', 'menu', 'home-example', 'note', 'property', 'compare', 'yes-test', 'true-cost', 'journal', 'direct', 'other'];
  const NEXT = 'A Brickloop advisor will review your question, explain the trade-offs and flag what still needs checking.';
  const NOT_INSTANT = 'A person reads every request, so the reply is not instant.';
  // Draft wording for Suraj to approve. No fee amount is stated anywhere on the site, so none is given here.
  const FEES = 'A developer may pay Brickloop a commission if you buy a home through us. If a separate fee would apply to you, we tell you the amount and ask for your agreement before any paid work starts. Sending this request does not commit you to a fee.';
  const CONSENT = {
    '': 'I agree that Brickloop may reply to this second-opinion request using the contact details above.',
    whatsapp: 'I agree that Brickloop may reply to this second-opinion request on WhatsApp.',
    phone: 'I agree that Brickloop may call me about this second-opinion request.',
    email: 'I agree that Brickloop may email me about this second-opinion request.',
  };
  const LIMITS = 'This only lets Brickloop reply to this request. It does not let us share your details with a developer, send you marketing or register an expression of interest (EOI) for you.';
  const REACH = { whatsapp: 'WhatsApp', phone: 'A phone call', email: 'Email' };
  const DRAFT = 'bl-so-draft', SENT = 'bl-so-sent';

  const blank = () => ({ v: 1, step: 1, concerns: [], other: '', homes: [], none: false, follow: '', useLife: false, useYes: false,
    name: '', phone: '', email: '', reach: '', useAcct: true, source: 'direct', page: '', yes: '', rid: '', sig: '' });
  let S = blank(), host = null, from = null, dlg = null, busy = false, msg = '';
  const save = () => { try { sessionStorage.setItem(DRAFT, JSON.stringify(S)); } catch (e) { /* fine without it */ } };
  const restore = () => { try { const x = JSON.parse(sessionStorage.getItem(DRAFT) || 'null'); return x && x.v === 1 ? { ...blank(), ...x } : null; } catch (e) { return null; } };
  const discard = () => { try { sessionStorage.removeItem(DRAFT); } catch (e) { /* nothing kept */ } S = blank(); };
  const started = x => !!(x && (x.concerns.length || x.homes.length || x.none || x.follow || x.phone || x.email || x.name));
  const sentRefs = () => { try { return JSON.parse(sessionStorage.getItem(SENT) || '{}'); } catch (e) { return {}; } };

  // Where the buyer started. Only listed homes (real listings) are carried in, never the fictional example's.
  function fromContext(o = {}, el) {
    const src = SOURCES.includes(o.src) ? o.src : 'other';
    const ids = [...String(o.projects || '').split(','), o.project || ''].map(x => x.trim()).filter(Boolean);
    const homes = [...new Set(ids)].filter(byId).slice(0, 3).map(id => ({ id }));
    const pageOf = () => { const h = (location.hash || '#top').split('?')[0]; return /^#\/brief\b/.test(h) ? '' : h.slice(0, 120); };
    return { src, homes, concern: CONCERNS.some(c => c[0] === o.concern) ? o.concern : '', yes: /^YES Test · /.test(o.open || '') ? String(o.open).slice(0, 200) : '', page: el ? pageOf() : '' };
  }
  // A draft from earlier in this tab is kept; a new entry point adds its homes and concern without dropping answers.
  function begin(ctx) {
    const had = restore();
    S = had && started(had) ? had : { ...blank(), step: 1 };
    S.source = ctx.src; S.page = ctx.page || S.page;
    ctx.homes.forEach(h => { if (S.homes.length < 3 && !S.homes.some(x => x.id === h.id)) S.homes.push(h); });
    if (ctx.homes.length) S.none = false;
    if (ctx.concern && !S.concerns.includes(ctx.concern)) S.concerns.push(ctx.concern);
    if (ctx.yes) S.yes = ctx.yes;
    S.step = 1; // the first question always comes first, even when a draft is resumed
    msg = '';
    save();
  }

  /* ---------- Drawing ---------- */
  const lifeSummary = () => { try { const t = window.BLDiscovery && window.BLDiscovery.told(); return t && t.length ? t.join(' · ').slice(0, 300) : ''; } catch (e) { return ''; } };
  const yesSummary = () => {
    if (S.yes) return S.yes;
    try { const y = window.BLAssess && window.BLAssess.yesOpen && window.BLAssess.yesOpen(); return y && (S.homes.some(h => h.id === y.home)) ? y.text : ''; } catch (e) { return ''; }
  };
  const homeLabel = h => h.id ? (byId(h.id) ? `${byId(h.id).name}, ${byId(h.id).loc}` : 'A listed home') : [h.name, h.loc].filter(Boolean).join(', ');
  const acct = () => (window.BLLead && window.BLLead.account && window.BLLead.account()) || null;
  const maskPhone = p => { const d = String(p || '').replace(/[^0-9]/g, ''); return d.length >= 4 ? `•••••• ${d.slice(-4)}` : '••••'; };
  const maskEmail = e => { const [u, d] = String(e || '').split('@'); return u && d ? `${u[0]}•••@${d}` : '•••'; };

  function shell(inner) {
    const n = S.step;
    return `<div class="so-top">
        <p class="so-step" id="so-step">${n <= 3 ? `Step ${n} of 3` : 'Sent'}</p>
        <div class="so-ctl">${n > 1 && n <= 3 ? '<button type="button" class="lk" data-so="back">Back</button>' : ''}<button type="button" class="lk so-x" data-so="close">Close</button></div>
      </div>
      <div class="so-body">${inner}</div>`;
  }

  function step1() {
    const other = S.concerns.includes('other');
    return `<form class="so-form" data-so-step="1" novalidate>
      <h2 class="so-h" tabindex="-1" id="so-h">What are you unsure about?</h2>
      <p class="so-lede">Choose one or more. An advisor starts from your question.</p>
      <fieldset class="so-opts" aria-describedby="so-c-e"><legend class="sr-only">What are you unsure about?</legend>
        ${CONCERNS.map(([k, t]) => `<label class="so-opt"><input type="checkbox" name="concern" value="${k}"${S.concerns.includes(k) ? ' checked' : ''}${k === 'other' ? ' aria-controls="so-other-w"' : ''}><span>${esc(t)}</span></label>`).join('')}
      </fieldset>
      <div class="so-other" id="so-other-w"${other ? '' : ' hidden'}>
        <label class="inp"><span>What else is on your mind?</span><input id="so-other" name="other" maxlength="200" autocomplete="off" value="${esc(S.other)}" aria-describedby="so-other-e"></label>
        <p class="err" id="so-other-e"></p>
      </div>
      <p class="err" id="so-c-e"></p>
      <button class="btn so-go" type="submit">Continue</button>
      <p class="so-fine so-disc"${started(S) ? '' : ' hidden'}><button type="button" class="lk" data-so="discard">Discard my answers</button></p>
    </form>`;
  }

  function homeRow(h, i) {
    if (h.id) {
      const l = byId(h.id);
      return `<li class="so-home"><div><b>${esc(l ? l.name : 'A listed home')}</b><small>${esc(l ? [l.loc, l.sample === false ? '' : 'Sample listing'].filter(Boolean).join(' · ') : '')}</small></div>
        <button type="button" class="lk" data-so="rm" data-i="${i}" aria-label="Remove ${esc(l ? l.name : 'this home')}">Remove</button></li>`;
    }
    return `<li class="so-home so-out"><div class="so-two">
        <label class="inp"><span>Project</span><input name="hname" data-i="${i}" maxlength="120" autocomplete="off" value="${esc(h.name)}" aria-describedby="so-h${i}-e"></label>
        <label class="inp"><span>Locality</span><input name="hloc" data-i="${i}" maxlength="80" autocomplete="off" value="${esc(h.loc)}" aria-describedby="so-h${i}-e"></label></div>
        <p class="err" id="so-h${i}-e"></p>
        <button type="button" class="lk" data-so="rm" data-i="${i}" aria-label="Remove ${esc(h.name || 'this home')}">Remove</button></li>`;
  }

  function step2() {
    const F = followFor(S.concerns), life = lifeSummary(), yes = yesSummary(), full = S.homes.length >= 3;
    const compare = S.concerns.includes('choose') && S.homes.length === 1 && !S.none;
    return `<form class="so-form" data-so-step="2" novalidate>
      <h2 class="so-h" tabindex="-1" id="so-h">Which home are you considering?</h2>
      <p class="so-lede">Up to three. A home we list, or one we don’t. No documents needed.</p>
      <div class="so-homes"${S.none ? ' hidden' : ''}>
        ${S.homes.length ? `<ol class="so-list" aria-label="Homes you are considering">${S.homes.map(homeRow).join('')}</ol>` : ''}
        ${compare ? '<p class="so-note" role="note">Choosing between homes? Add the other one here. You can also continue with one.</p>' : ''}
        ${full ? '<p class="so-fine">That’s three homes, the most we compare at once.</p>' : `
        <div class="so-find">
          <label class="inp"><span>Search our homes</span><input id="so-q" type="search" autocomplete="off" maxlength="60" aria-controls="so-res" aria-describedby="so-res-n"></label>
          <p class="so-fine" id="so-res-n" role="status" aria-live="polite"></p>
          <ul class="so-res" id="so-res"></ul>
          <button type="button" class="lk" data-so="out">Add a project we don’t list</button>
        </div>`}
      </div>
      <label class="so-opt so-none"><input type="checkbox" name="none"${S.none ? ' checked' : ''}><span>I haven’t shortlisted yet</span></label>
      <p class="err" id="so-homes-e"></p>
      ${F ? `<div class="so-follow">${F.opts
        ? `<label class="sel"><span>${esc(F.label)} <i>Optional</i></span><select name="follow" id="so-follow"><option value="">Choose one</option>${F.opts.map(o => `<option${o === S.follow ? ' selected' : ''}>${esc(o)}</option>`).join('')}</select></label>`
        : `<label class="inp"><span>${esc(F.label)} <i>Optional</i></span><input name="follow" id="so-follow" maxlength="300" autocomplete="off" value="${esc(S.follow)}" aria-describedby="so-follow-h"></label><p class="so-fine" id="so-follow-h">${esc(F.hint)}</p>`}</div>` : ''}
      ${life || yes ? `<fieldset class="so-reuse"><legend>Use what you already told us? <i>Optional</i></legend>
        ${life ? `<label class="consent"><input type="checkbox" name="useLife"${S.useLife ? ' checked' : ''}><span>Add my Life Profile answers<br><small>${esc(life)}</small></span></label>` : ''}
        ${yes ? `<label class="consent"><input type="checkbox" name="useYes"${S.useYes ? ' checked' : ''}><span>Add the open questions from my YES Test<br><small>${esc(yes)}</small></span></label>` : ''}
      </fieldset>` : ''}
      <button class="btn so-go" type="submit">Continue</button>
    </form>`;
  }

  // Exactly what goes to Brickloop, as the buyer will see it before sending
  function shareRows(a) {
    const F = followFor(S.concerns), rows = [];
    rows.push(['Unsure about', S.concerns.map(k => k === 'other' && S.other ? `Something else: ${S.other}` : concernName(k)).join('; ')]);
    rows.push(['Homes', S.none ? 'Not shortlisted yet' : S.homes.map(h => homeLabel(h) + (h.id ? '' : ' (not listed by us)')).join('; ')]);
    if (F && S.follow) rows.push([F.label.replace(/\?$/, ''), S.follow]);
    if (S.useLife && lifeSummary()) rows.push(['Life Profile', lifeSummary()]);
    if (S.useYes && yesSummary()) rows.push(['YES Test', yesSummary().replace(/^YES Test · /, '')]);
    if (a) {
      rows.push(['Name', S.name.trim() || 'Not given']);
      if (S.phone.trim()) rows.push(['Mobile', S.phone.trim()]);
      if (S.email.trim()) rows.push(['Email', S.email.trim()]);
      rows.push(['Reply by', REACH[channel()] || '']);
    }
    return rows;
  }
  // WhatsApp, or a call only when chosen, for a mobile; email when only an email is given (or chosen beside a mobile)
  const reachKeys = () => S.phone.trim() ? ['whatsapp', 'phone', ...(S.email.trim() ? ['email'] : [])] : [];
  const reachHtml = () => `<legend>How should we reply?</legend>${reachKeys().map((k, i) => `<label><input type="radio" name="reach" value="${k}" id="so-reach-${i}"${channel() === k ? ' checked' : ''}><span>${REACH[k]}</span></label>`).join('')}`;
  const channel = () => !S.phone.trim() ? (S.email.trim() ? 'email' : '') : (S.reach === 'phone' ? 'phone' : S.reach === 'email' && S.email.trim() ? 'email' : 'whatsapp');

  function step3() {
    const A = acct(), useA = !!(A && S.useAcct);
    if (useA) { S.phone = A.phone || ''; S.email = A.email || ''; if (!S.name) S.name = A.name || ''; }
    const ch = channel();
    const summary = shareRows(false);
    return `<form class="so-form" data-so-step="3" novalidate>
      <h2 class="so-h" tabindex="-1" id="so-h">Where should we send our reply?</h2>
      <div class="so-sum"><h3 class="so-sh">Your question</h3>
        <dl>${summary.map(([k, v], i) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd>${i < 2 ? `<button type="button" class="lk" data-so="edit" data-to="${i === 0 ? 1 : 2}" aria-label="Edit ${esc(k.toLowerCase())}">Edit</button>` : ''}</div>`).join('')}</dl>
        <button type="button" class="lk" data-so="edit" data-to="2">Edit the details</button>
      </div>
      <div class="so-next"><p><b>What happens next.</b> ${esc(NEXT)} ${esc(NOT_INSTANT)}</p>
        <p class="so-fee"><b>Fees.</b> ${esc(FEES)} <a class="lk" href="#/about" target="_blank" rel="noopener">About and fees<span class="sr"> (opens in a new tab)</span></a></p></div>
      ${useA ? `<div class="so-acct"><p>We’ll reply to the details on your Brickloop account:</p>
          <ul>${A.phone ? `<li>Mobile ${esc(maskPhone(A.phone))}</li>` : ''}${A.email ? `<li>Email ${esc(maskEmail(A.email))} <small>(your sign-in email)</small></li>` : ''}</ul>
          <button type="button" class="lk" data-so="change">Use a different mobile or email</button></div>`
        : `<p class="so-fine" id="so-reach-h">A mobile number or an email is enough.</p>
        <div class="so-two">
          <div class="fld"><label class="inp"><span>Mobile number</span><input id="so-phone" name="phone" type="tel" inputmode="tel" autocomplete="tel" maxlength="20" value="${esc(S.phone)}" aria-describedby="so-reach-h so-phone-e"></label><p class="err" id="so-phone-e"></p></div>
          <div class="fld"><label class="inp"><span>Email</span><input id="so-email" name="email" type="email" inputmode="email" autocomplete="email" maxlength="200" value="${esc(S.email)}" aria-describedby="so-reach-h so-email-e"></label><p class="err" id="so-email-e"></p></div>
        </div>
        ${A ? '<button type="button" class="lk" data-so="useacct">Use my account details instead</button>' : ''}`}
      <label class="inp"><span>Your name <i>Optional</i></span><input id="so-name" name="name" autocomplete="name" maxlength="120" value="${esc(S.name)}"></label>
      <fieldset class="chips so-reach" data-k="${reachKeys().join()}"${S.phone.trim() ? '' : ' hidden'}>${reachHtml()}</fieldset>
      <p class="so-fine so-emailonly"${!S.phone.trim() && S.email.trim() ? '' : ' hidden'}>We’ll reply by email.</p>
      <div class="so-share"><h3 class="so-sh">What we’ll send to Brickloop</h3>
        <dl id="so-share">${shareRows(true).map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
        ${useA ? '<p class="so-fine">As you are signed in, your account’s name, mobile and email are kept with this request.</p>' : ''}
        <p class="so-fine">Also sent: the page you started from, and when you agreed below.</p></div>
      <label class="consent"><input type="checkbox" name="consent" aria-describedby="so-limits so-consent-e"><span id="so-consent-t">${esc(CONSENT[ch])}</span></label>
      <p class="so-fine" id="so-limits">${esc(LIMITS)} <a class="lk" href="#/privacy" target="_blank" rel="noopener">Privacy notice<span class="sr"> (opens in a new tab)</span></a></p>
      <p class="err" id="so-consent-e"></p>
      <button class="btn so-go" type="submit" id="so-send">Request my second opinion</button>
      <p class="so-msg" role="status" id="so-msg">${msg}</p>
      <p class="so-fine"><button type="button" class="lk" data-so="discard">Discard my answers</button></p>
    </form>`;
  }

  function sentView(ref, again) {
    const ch = channel(), to = ch === 'email' ? `by email at ${S.email.trim()}` : ch === 'phone' ? `with a call on ${S.phone.trim()}` : `on WhatsApp at ${S.phone.trim()}`;
    return `<div class="so-done"><p class="eyebrow dk">Request received</p>
      <h2 class="so-h" tabindex="-1" id="so-h">${S.name.trim() ? `Thank you, ${esc(S.name.trim().split(' ')[0])}.` : 'Thank you.'}</h2>
      <p>${again ? 'We already have this request, so we have not saved it twice.' : 'We have saved your request.'} Your reference is <b>${esc(ref)}</b>.</p>
      <p>${esc(NEXT)} We’ll reply ${esc(to)}.</p>
      <button type="button" class="btn" data-so="close">Close</button></div>`;
  }

  function draw(focus = true) {
    if (!host) return;
    const box = $('.so', host);
    box.innerHTML = shell(S.step === 1 ? step1() : S.step === 2 ? step2() : step3());
    if (focus) { const h = $('#so-h', box); h && h.focus({ preventScroll: false }); if (host.matches && host.matches('dialog')) $('.so', host).scrollTop = 0; }
  }

  /* ---------- Reading the form into the draft ---------- */
  function read(fm) {
    const st = fm.dataset.soStep;
    if (st === '1') {
      S.concerns = $$('input[name="concern"]:checked', fm).map(x => x.value);
      S.other = S.concerns.includes('other') ? fm.elements.other.value.replace(/\s+/g, ' ').slice(0, 200) : '';
    } else if (st === '2') {
      $$('input[name="hname"]', fm).forEach(x => { const h = S.homes[+x.dataset.i]; if (h) h.name = x.value.replace(/\s+/g, ' ').slice(0, 120); });
      $$('input[name="hloc"]', fm).forEach(x => { const h = S.homes[+x.dataset.i]; if (h) h.loc = x.value.replace(/\s+/g, ' ').slice(0, 80); });
      S.none = !!(fm.elements.none && fm.elements.none.checked);
      if (fm.elements.follow) S.follow = fm.elements.follow.value.replace(/\s+/g, ' ').slice(0, 300);
      S.useLife = !!(fm.elements.useLife && fm.elements.useLife.checked);
      S.useYes = !!(fm.elements.useYes && fm.elements.useYes.checked);
    } else if (st === '3') {
      if (fm.elements.phone) { S.phone = fm.elements.phone.value.slice(0, 20); S.email = fm.elements.email.value.slice(0, 200); }
      S.name = fm.elements.name.value.replace(/\s+/g, ' ').slice(0, 120);
      const r = $('input[name="reach"]:checked', fm); if (r) S.reach = r.value;
    }
    save();
  }
  const err = (fm, id, text, el) => { const p = $('#' + id, fm); if (p) p.textContent = text || ''; if (el) el.setAttribute('aria-invalid', text ? 'true' : 'false'); return text ? el : null; };

  function check(fm) {
    const st = fm.dataset.soStep, bad = [];
    if (st === '1') {
      const one = err(fm, 'so-c-e', S.concerns.length ? '' : 'Choose at least one.', $('input[name="concern"]', fm)); if (one) bad.push(one);
      if (S.concerns.includes('other')) { const o = err(fm, 'so-other-e', S.other.trim().length >= 2 ? '' : 'Tell us in a few words, or untick Something else.', fm.elements.other); if (o) bad.push(o); }
    } else if (st === '2') {
      const homesOk = S.none || S.homes.length;
      const h = err(fm, 'so-homes-e', homesOk ? '' : 'Add a home, or tick I haven’t shortlisted yet.', $('#so-q', fm) || fm.elements.none); if (h) bad.push(h);
      if (!S.none) S.homes.forEach((x, i) => {
        if (x.id) return;
        const n = $(`input[name="hname"][data-i="${i}"]`, fm), l = $(`input[name="hloc"][data-i="${i}"]`, fm);
        const text = x.name.trim().length < 2 ? 'Add the project’s name.' : x.loc.trim().length < 2 ? 'Add its locality.' : '';
        err(fm, `so-h${i}-e`, text);
        n.setAttribute('aria-invalid', x.name.trim().length < 2 ? 'true' : 'false'); l.setAttribute('aria-invalid', !text || x.name.trim().length < 2 ? 'false' : 'true');
        if (text) bad.push(x.name.trim().length < 2 ? n : l);
      });
    } else if (st === '3') {
      const A = acct(), useA = !!(A && S.useAcct), phone = S.phone.trim(), email = S.email.trim();
      if (!useA) {
        const P = window.BLLead || {};
        const noWay = !phone && !email;
        const pm = noWay ? 'Add a mobile number or an email address.' : phone && P.phoneOk && !P.phoneOk(phone) ? 'Enter a 10-digit mobile number, or + and your country code.' : '';
        const e1 = err(fm, 'so-phone-e', pm, fm.elements.phone); if (e1) bad.push(e1);
        const em = email && P.emailOk && !P.emailOk(email) ? 'Check the email address.' : '';
        const e2 = err(fm, 'so-email-e', em, fm.elements.email); if (e2) bad.push(e2);
      }
      const c = err(fm, 'so-consent-e', fm.elements.consent.checked ? '' : 'Tick the box so we can reply to you.', fm.elements.consent); if (c) bad.push(c);
    }
    if (bad.length) bad[0].focus();
    return !bad.length;
  }

  /* ---------- Sending: one request, only after the buyer asks for it ---------- */
  const uuid = () => (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); });
  function request(consentAt) {
    const F = followFor(S.concerns), ch = channel(), life = S.useLife ? lifeSummary() : '', yes = S.useYes ? yesSummary() : '';
    const homes = S.none ? [] : S.homes.map(h => h.id ? { project_id: h.id } : { name: h.name.trim(), locality: h.loc.trim() });
    const names = S.none ? '' : S.homes.map(homeLabel).join('; ');
    const lines = ['Second opinion request.',
      'Unsure about: ' + S.concerns.map(k => k === 'other' ? `Something else (${S.other.trim()})` : concernName(k)).join('; '),
      'Homes: ' + (S.none ? 'not shortlisted yet' : S.homes.map(h => homeLabel(h) + (h.id ? ` (listed, ref ${h.id})` : ' (not listed)')).join('; ')),
      F && S.follow ? `${F.label} ${S.follow}` : '',
      life ? 'Life Profile shared by buyer: ' + life : '',
      yes ? yes : ''].filter(Boolean);
    const details = {
      contact_channel: ch, call_opt_in: ch === 'phone', consent_version: (window.BL_CONFIG && window.BL_CONFIG.consentVersion) || 'draft-1',
      consent_at: consentAt, request_id: S.rid, source: S.source,
      concerns: S.concerns.slice(), homes, no_shortlist: S.none,
    };
    if (S.concerns.includes('other')) details.concern_other = S.other.trim();
    if (names) details.home = names.slice(0, 200);
    if (F && S.follow) { details.followup_q = F.q; details.followup = S.follow.trim(); }
    if (life) details.life_profile = life;
    if (yes) details.open_items = yes.slice(0, 200);
    const em = S.email.trim(); if (em) details.email = em;
    const firstListed = S.none ? null : (S.homes.find(h => h.id) || {}).id || null;
    return {
      full_name: S.name.trim(), phone: S.phone.trim(), intent: 'second_opinion', consent: true, consent_wording: CONSENT[ch],
      project: firstListed, preferred_time: null, message: lines.join('\n').slice(0, 1000), details,
      page: (S.page || '#/brief/second_opinion').slice(0, 120),
    };
  }

  async function send(fm) {
    if (busy) return; // a second tap while sending does nothing
    const L = window.BLLead;
    if (!L || !L.submit) { say(fm, 'We could not send that just now. Your answers are still here.'); return; }
    // The same answers keep the same request id, so a retry after a lost reply never saves a second request.
    const sig = JSON.stringify([S.concerns, S.other, S.homes, S.none, S.follow, S.useLife, S.useYes, S.name, S.phone, S.email, channel(), S.useAcct]);
    if (!S.rid || S.sig !== sig) { S.rid = uuid(); S.sig = sig; save(); }
    const already = sentRefs()[S.rid];
    if (already) return finish(already, true);
    const consentAt = new Date().toISOString();
    const args = request(consentAt);
    const attr = L.attribution ? L.attribution() : null; if (attr && Object.keys(attr).length) args.details.attribution = attr;
    busy = true;
    const b = $('#so-send', fm), bt = b.textContent; b.disabled = true; b.textContent = 'Sending…'; b.setAttribute('aria-busy', 'true');
    say(fm, '');
    try {
      const ref = await L.submit(args);
      try { sessionStorage.setItem(SENT, JSON.stringify({ ...sentRefs(), [S.rid]: ref })); } catch (e) { /* fine */ }
      busy = false;
      finish(ref, false);
      if (L.crmKick) L.crmKick();
    } catch (e) {
      busy = false;
      const why = (L.nice && L.nice(e && e.message)) || '';
      b.disabled = false; b.textContent = bt; b.removeAttribute('aria-busy');
      say(fm, `${esc(why || 'We could not send that just now.')} Your answers are still here. Please try again, or <a class="lk" href="tel:${L.TEL}">call ${L.TEL_TXT}</a> or <a class="lk" href="${esc(L.wa('Hi Brickloop, I would like a second opinion on a home.'))}" target="_blank" rel="noopener">WhatsApp us</a>.`);
    }
  }
  const say = (fm, html) => { msg = html; const p = $('#so-msg', fm); if (p) p.innerHTML = html; };
  let backTo = '';
  function finish(ref, again) {
    const keepForView = { ...S };
    discard(); // cleared on submission
    S = keepForView; S.step = 4; backTo = keepForView.page;
    const box = $('.so', host); if (!box) return;
    box.innerHTML = shell(sentView(ref, again));
    S = blank(); S.step = 4;
    const h = $('#so-h', box); h && h.focus();
  }

  /* ---------- Events inside the flow ---------- */
  function wire(root) {
    root.addEventListener('submit', e => {
      const fm = e.target.closest('.so-form'); if (!fm) return;
      e.preventDefault();
      read(fm);
      if (!check(fm)) return;
      if (fm.dataset.soStep === '3') return send(fm);
      S.step = Math.min(3, +fm.dataset.soStep + 1); msg = ''; save(); draw();
    });
    root.addEventListener('change', e => {
      const fm = e.target.closest('.so-form'); if (!fm) return;
      const t = e.target;
      if (t.name === 'concern' && t.value === 'other') { const w = $('#so-other-w', fm); w.hidden = !t.checked; if (t.checked) fm.elements.other.focus(); }
      if (t.name === 'none') { $('.so-homes', fm).hidden = t.checked; read(fm); return; }
      if (t.name === 'reach') {
        // The consent names the way we reply, so a new choice asks for the tick again.
        read(fm); fm.elements.consent.checked = false; $('#so-consent-t', fm).textContent = CONSENT[channel()];
        refreshShare(fm); return;
      }
      read(fm);
      if (fm.dataset.soStep === '1' && t.name === 'concern') { err(fm, 'so-c-e', ''); const dc = $('.so-disc', fm); if (dc) dc.hidden = !started(S); }
    });
    root.addEventListener('input', e => {
      const fm = e.target.closest('.so-form'); if (!fm) return;
      const t = e.target;
      if (t.id === 'so-q') return search(fm, t.value);
      if (fm.dataset.soStep === '3' && (t.name === 'phone' || t.name === 'email' || t.name === 'name')) {
        const before = channel(); read(fm);
        // The reply choices follow the mobile and email given; the consent is asked again if the way to reply changes.
        const r = $('.so-reach', fm), has = !!S.phone.trim(), only = !has && !!S.email.trim(), k = reachKeys().join();
        if (r.dataset.k !== k) { r.dataset.k = k; r.hidden = !has; r.innerHTML = reachHtml(); }
        $('.so-emailonly', fm).hidden = !only;
        if (channel() !== before) { fm.elements.consent.checked = false; $('#so-consent-t', fm).textContent = CONSENT[channel()]; }
        refreshShare(fm);
        return;
      }
      read(fm);
    });
    root.addEventListener('click', e => {
      const t = e.target.closest('[data-so]'); if (!t) return;
      const fm = t.closest('.so-form');
      if (fm) read(fm);
      const a = t.dataset.so;
      if (a === 'close') return close();
      if (a === 'back') { S.step = Math.max(1, S.step - 1); msg = ''; save(); return draw(); }
      if (a === 'edit') { S.step = +t.dataset.to; msg = ''; save(); return draw(); }
      if (a === 'discard') {
        if (!confirm('Discard your answers? Nothing has been sent.')) return;
        discard(); S.source = S.source || 'direct'; return draw();
      }
      if (a === 'pick') {
        if (S.homes.length < 3 && !S.homes.some(h => h.id === t.dataset.id)) S.homes.push({ id: t.dataset.id });
        S.none = false; save(); draw(false); const q = $('#so-q', host); (q || $('#so-h', host)).focus(); return;
      }
      if (a === 'out') {
        if (S.homes.length < 3) S.homes.push({ name: ($('#so-q', host) || {}).value ? $('#so-q', host).value.trim().slice(0, 120) : '', loc: '' });
        S.none = false; save(); draw(false);
        const ins = $$('input[name="hname"]', host); const last = ins[ins.length - 1]; last && (last.value ? $$('input[name="hloc"]', host).pop().focus() : last.focus());
        return;
      }
      if (a === 'rm') {
        const i = +t.dataset.i; S.homes.splice(i, 1); S.rid = ''; save(); draw(false);
        const q = $('#so-q', host); (q || $('#so-h', host)).focus(); return;
      }
      if (a === 'change') { S.useAcct = false; S.phone = ''; S.email = ''; S.reach = ''; save(); draw(false); const p = $('#so-phone', host); p && p.focus(); return; }
      if (a === 'useacct') { S.useAcct = true; save(); draw(false); const c = $('input[name="consent"]', host); c && c.focus(); return; }
    });
  }
  function refreshShare(fm) {
    const dl = $('#so-share', fm); if (!dl) return;
    dl.innerHTML = shareRows(true).map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('');
  }
  function search(fm, q) {
    const res = $('#so-res', fm), n = $('#so-res-n', fm), w = q.trim().toLowerCase();
    if (!w) { res.innerHTML = ''; n.textContent = ''; return; }
    const hits = listings().filter(l => !S.homes.some(h => h.id === l.id) && [l.name, l.loc, l.mm, l.dev].filter(Boolean).join(' ').toLowerCase().includes(w)).slice(0, 6);
    res.innerHTML = hits.map(l => `<li><button type="button" class="so-pick" data-so="pick" data-id="${esc(l.id)}"><b>${esc(l.name)}</b><small>${esc([l.loc, l.sample === false ? '' : 'Sample listing'].filter(Boolean).join(' · '))}</small><span aria-hidden="true">Add</span></button></li>`).join('');
    n.textContent = hits.length ? `${hits.length} ${hits.length === 1 ? 'home matches' : 'homes match'}.` : 'No home we list matches. You can add it as a project we don’t list.';
  }

  /* ---------- Opening and closing ---------- */
  function open(o = {}, el) {
    if (!dlg) {
      document.body.insertAdjacentHTML('beforeend', `<dialog class="sosheet" aria-labelledby="so-h"><div class="so" data-host="dialog"></div></dialog>`);
      dlg = $('dialog.sosheet');
      wire(dlg);
      dlg.addEventListener('click', e => { if (e.target === dlg) close(); });
      dlg.addEventListener('cancel', e => { e.preventDefault(); close(); }); // Escape keeps the draft, like Close
      dlg.addEventListener('close', () => { document.documentElement.classList.remove('lsopen'); returnFocus(); });
    }
    from = el || document.activeElement;
    begin(fromContext(o, el || null));
    host = dlg;
    document.documentElement.classList.add('lsopen');
    if (!dlg.open) dlg.showModal();
    draw();
    refreshAccount();
  }
  // A signed-in buyer's masked contact replaces the empty fields once the account has loaded, unless they are part way through.
  function refreshAccount() {
    const L = window.BLLead; if (!L || !L.loadAccount || !window.BLDB) return;
    const had = !!acct();
    L.loadAccount().then(() => { if (!had && acct() && S.step === 3 && host && !$('.so-form input[name="consent"]:checked', host)) draw(false); }).catch(() => {});
  }
  // Back on the action that opened it. A menu item that closed with the menu hands focus to the menu's button.
  function returnFocus() {
    const el = from; from = null;
    if (!el || !el.isConnected) return;
    const shown = x => x && x.isConnected && !x.closest('[hidden]') && x.getClientRects().length > 0;
    if (shown(el)) return el.focus();
    const grp = el.closest('.ng'), b = grp && $('.ngb', grp);
    if (shown(b)) return b.focus();
    const m = $('.menu'); if (shown(m)) m.focus();
  }
  function close() {
    if (busy) return; // stay open until the request has an answer
    if (host === dlg && dlg) { if (dlg.open) dlg.close(); return; }
    // The page: go back to where the buyer was, or to the homepage from a direct link
    const to = S.page || backTo || '#top'; backTo = '';
    location.hash = to;
  }

  // #/brief/second_opinion as a page (direct links and shared links)
  function page(v) {
    if (dlg && dlg.open) dlg.close();
    host = v;
    v.innerHTML = `<section class="sec so-page"><div class="wrap narrow"><p class="eyebrow dk">Get a second opinion</p><div class="so" data-host="page"></div></div></section>`;
    wire(v.firstElementChild);
    const had = restore();
    begin({ src: had && had.source && had.source !== 'other' ? had.source : 'direct', homes: [], concern: '', yes: '', page: '' });
    draw(false);
    return 'Get a second opinion';
  }
  document.addEventListener('bl-session', () => setTimeout(refreshAccount, 0));

  window.BLOpinion = { open, page, drawExample, CONCERNS, request: () => request(new Date().toISOString()), state: () => JSON.parse(JSON.stringify(S)) };
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', drawExample) : drawExample();
})();
