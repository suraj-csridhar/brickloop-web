/* Brickloop EOI page (#/eoi): what an expression of interest is, the four formats, and how Brickloop helps.
   The words carry everything. A line drawing shows the journey; on capable devices a three.js scene
   (vendor/eoi-gl.js, loaded only when the journey section comes near) takes its place. */
(() => {
  const P = window.BLPages, U = window.BLUI;
  if (!P || !U) return;
  const { hero, cta } = P.parts, { $, $$, reduce } = U;
  const ver = (document.currentScript && new URL(document.currentScript.src).search) || '';

  const TYPES = [
    { k: 'online-free', mode: 'online', paid: false, name: 'Online, non-paid', confirm: 'A one-time password (OTP) on the developer’s portal', pay: 'No, nothing is paid', how: 'The quickest route. We register your details online and you confirm with the OTP.' },
    { k: 'online-paid', mode: 'online', paid: true, name: 'Online, paid', confirm: 'An OTP, then payment through the developer’s secure link', pay: 'Yes, an EOI token amount', how: 'Stronger allotment priority. You pay the developer directly, online.' },
    { k: 'offline-free', mode: 'offline', paid: false, name: 'Offline, non-paid', confirm: 'The developer’s EOI form and a cancelled, non-bankable cheque', pay: 'No, nothing is debited', how: 'An advisor meets you to complete the form. The cheque is never encashed; it only confirms you are a genuine buyer.' },
    { k: 'offline-paid', mode: 'offline', paid: true, name: 'Offline, paid', confirm: 'The developer’s EOI form and a bankable cheque', pay: 'Yes, an EOI token amount', how: 'The highest priority at traditional launches. An advisor collects your signed form and cheque in person and submits them to the developer.' },
  ];
  const CAP = {
    'online-free': 'Online, non-paid: you confirm with an OTP from the developer. Nothing is paid.',
    'online-paid': 'Online, paid: you confirm with an OTP and pay the developer through its own secure link.',
    'offline-free': 'Offline, non-paid: an advisor meets you with the form. Your cheque is never encashed.',
    'offline-paid': 'Offline, paid: an advisor collects your form and a cheque drawn in the developer’s name, and submits both.',
  };
  const STEPS = [
    ['Share your interest', () => '<p>Tell us your name, mobile number and the configuration you want. We register your interest with the developer straight away.</p>'],
    ['Complete verification', s => `<p class="eoiv${s.mode === 'online' ? ' on' : ''}"><b>Online EOIs.</b> The developer sends you an OTP, and a secure payment link if the EOI is paid. Confirming takes minutes.</p>
      <p class="eoiv${s.mode === 'offline' ? ' on' : ''}"><b>Offline EOIs.</b> A Brickloop advisor meets you in person to complete the developer’s form, collects the cheque and submits both on your behalf.</p>`],
    ['Prepare for launch', () => '<p>Before launch day, we sit down with you to set your exact criteria: configuration, Vaastu, floor and view, budget ceiling, payment plan and your best alternatives. When inventory opens, every decision is already made.</p>'],
    ['Choose on launch day', () => '<p>Your Brickloop advisor stays with you through live unit selection, so you can secure the home you planned for without a rushed decision.</p>'],
  ];
  const NAMES = ['Your interest', 'Verification', 'Launch plan', 'Launch day'];

  /* The line drawing: the same four stops as the 3D scene, with the parts that change by format */
  const drawing = () => `<svg class="eoisvg" viewBox="0 0 680 420" focusable="false">
    <path class="trk" d="M100 300 C170 300 190 160 260 160 S350 290 420 290 S510 140 580 140"/>
    <path class="trk on" pathLength="100" d="M100 300 C170 300 190 160 260 160 S350 290 420 290 S510 140 580 140"/>
    <g class="g-pay"><path class="arc" d="M268 128 Q420 20 566 104"/><circle class="coin" cx="420" cy="62" r="9"/><text x="420" y="36">Paid straight to the developer</text></g>
    ${[[100, 300], [260, 160], [420, 290], [580, 140]].map(([x, y], i) => `<g class="n n${i}"><rect class="box" x="${x - 32}" y="${y - 32}" width="64" height="64"/>
      <text class="nm" x="${x}" y="${y + 56}">${i + 1} · ${NAMES[i]}</text></g>`).join('')}
    <g class="gl0"><rect x="88" y="284" width="24" height="32"/><path d="M93 293h14M93 300h14M93 307h9"/></g>
    <g class="g-on"><rect x="250" y="142" width="20" height="36"/>${[0, 1, 2, 3, 4, 5].map(i => `<rect class="dot" x="${253 + (i % 3) * 5.5}" y="${151 + Math.floor(i / 3) * 6}" width="3.5" height="3.5"/>`).join('')}</g>
    <g class="g-off"><rect x="242" y="146" width="18" height="24"/><path d="M245 153h12M245 158h12M245 163h8"/><rect class="chq" x="256" y="162" width="22" height="10"/><path class="x" d="M256 162l22 10"/>
      <circle cx="214" cy="146" r="6"/><path d="M204 170v-8a10 10 0 0 1 20 0v8z"/></g>
    <g class="gl2">${[0, 1, 2, 3, 4, 5, 6, 7, 8].map(i => `<rect class="${[1, 4, 8].includes(i) ? 'pick' : ''}" x="${405 + (i % 3) * 11}" y="${275 + Math.floor(i / 3) * 11}" width="8" height="8"/>`).join('')}</g>
    <g class="gl3"><rect x="568" y="114" width="24" height="52"/>${[0, 1, 2, 3, 4, 5, 6, 7].map(i => `<rect class="${i === 2 ? 'win on' : 'win'}" x="${573 + (i % 2) * 9}" y="${120 + Math.floor(i / 2) * 11}" width="5" height="6"/>`).join('')}</g>
  </svg>`;

  const state = { mode: 'online', paid: false, step: 0 };
  let gl = null, glAsked = false;
  const key = () => `${state.mode}-${state.paid ? 'paid' : 'free'}`;

  function sync(v) {
    const fig = $('.eoifig', v); if (!fig) return;
    const svg = $('.eoisvg', fig);
    svg.dataset.mode = state.mode; svg.dataset.paid = state.paid; svg.dataset.step = state.step;
    $('.trk.on', svg).style.strokeDashoffset = 100 - [4, 36, 66, 100][state.step];
    $$('[data-eoimode]', v).forEach(b => b.setAttribute('aria-pressed', b.dataset.eoimode === state.mode));
    $$('[data-eoipaid]', v).forEach(b => b.setAttribute('aria-pressed', b.dataset.eoipaid === String(state.paid)));
    $$('.eoitypes tbody tr', v).forEach(tr => { const on = tr.dataset.k === key(); tr.classList.toggle('on', on); $('button', tr).setAttribute('aria-pressed', on); });
    $$('.eoisteps > li', v).forEach((li, i) => li.classList.toggle('on', i === state.step));
    $('.eoisteps li:nth-child(2) .eoivx', v).innerHTML = STEPS[1][1](state);
    const cap = $('.eoicap', v), t = CAP[key()];
    if (cap.textContent !== t) cap.textContent = t;
    if (gl) gl.set({ ...state });
  }

  /* The 3D scene: only with motion allowed, no data saver, a capable device and WebGL. Without it the drawing stays. */
  const conn = navigator.connection || {};
  const force = /[?&]gl=force(&|$)/.test(location.search);
  const capable = () => force || !reduce && !conn.saveData && !/(^|-)2g|3g/.test(conn.effectiveType || '') &&
    (navigator.deviceMemory || 8) >= 4 && (navigator.hardwareConcurrency || 8) >= 4 &&
    !!window.WebGLRenderingContext && !!window.ResizeObserver && 'noModule' in document.createElement('script');
  function startGl(v) {
    if (glAsked || !capable()) return;
    const stage = $('.eoistage', v); if (!stage) return;
    glAsked = true;
    import(new URL('vendor/eoi-gl.js' + ver, document.baseURI).href)
      .then(m => {
        if (!stage.isConnected) { glAsked = false; return; }
        gl = m.start(stage, { ...state, force, onEnd: () => { gl = null; glAsked = false; stage.classList.remove('gl-on'); } });
      })
      .catch(() => { glAsked = false; /* the drawing stays */ });
  }

  function page(v) {
    gl = null; glAsked = false; state.step = 0;
    v.innerHTML = hero('Expression of interest', 'Your priority pass to <em>launch day.</em>',
      'Before a new project opens to the public, the developer invites expressions of interest (EOIs). An EOI places you ahead in the queue for the most sought-after units, from views and floors to Vaastu-compliant layouts, and often unlocks early launch pricing.') + `
    <section class="sec eoi-types"><div class="wrap">
      <div class="center"><p class="eyebrow dk rv">Four formats</p><h2 class="h-xl rv d1">Every EOI, <em>at a glance.</em></h2>
        <p class="lede rv d2">Developers collect EOIs online or offline, and each can be non-paid or paid. The format decides how you confirm and whether a token amount is involved.</p></div>
      <div class="eoitw rv"><table class="eoitypes">
        <caption class="sr">The four EOI formats. Choose one to see it in the journey below.</caption>
        <thead><tr><th scope="col">Format</th><th scope="col">How you confirm</th><th scope="col">Payment</th><th scope="col">What to expect</th></tr></thead>
        <tbody>${TYPES.map(t => `<tr data-k="${t.k}"><th scope="row"><button type="button" data-eoik="${t.k}" aria-pressed="false">${t.name}</button></th><td data-l="How you confirm">${t.confirm}</td><td data-l="Payment">${t.pay}</td><td data-l="What to expect">${t.how}</td></tr>`).join('')}</tbody>
      </table></div>
    </div></section>
    <section class="sec dark eoij" id="eoi-journey" aria-labelledby="eoij-h"><div class="wrap">
      <div class="center"><p class="eyebrow rv">With Brickloop</p><h2 class="h-xl rv d1" id="eoij-h">Your journey, <em>handled.</em></h2>
        <p class="lede rv d2">Whatever format the developer uses, we take care of the work at every stage.</p></div>
      <div class="eoictl rv" role="group" aria-label="Show an EOI format">
        <div class="seg" role="group" aria-label="How the developer collects it"><span aria-hidden="true">Collected</span><button type="button" data-eoimode="online">Online</button><button type="button" data-eoimode="offline">Offline</button></div>
        <div class="seg" role="group" aria-label="Payment"><span aria-hidden="true">Payment</span><button type="button" data-eoipaid="false">Non-paid</button><button type="button" data-eoipaid="true">Paid</button></div>
      </div>
      <div class="eoigrid">
        <figure class="eoifig"><div class="eoistage" aria-hidden="true">${drawing()}<div class="eoilbl"></div></div>
          <figcaption class="eoicap" aria-live="polite"></figcaption></figure>
        <ol class="eoisteps">${STEPS.map(([t, body], i) => `<li data-s="${i}"><span class="n">0${i + 1}</span><h3>${t}</h3><div class="eoivx">${body(state)}</div></li>`).join('')}</ol>
      </div>
      <p class="eoiexit">You can step back at any stage. Tell your advisor you are no longer interested and we close your EOI, with no further calls or messages about it.</p>
    </div></section>
    <section class="sec ivory"><div class="wrap">
      <div class="center"><p class="eyebrow dk rv">Before you register</p><h2 class="h-xl rv d1">Two things <em>to know.</em></h2></div>
      <div class="three two">${[
        ['An EOI is not a commitment to buy', 'It secures your place in the queue, nothing more. If the final price or availability does not meet your expectations, you are under no obligation to book a unit.'],
        ['Your money goes only to the developer', 'In a paid EOI, every payment and bankable cheque is made out to the developer, never to an advisor or to Brickloop. If you decide not to proceed, it is refunded under the developer’s launch policy.'],
      ].map(([t, d], i) => `<div class="tc rv d${i + 1}"><span class="n">0${i + 1}</span><h3>${t}</h3><p>${d}</p></div>`).join('')}</div>
      <p class="center eoimore rv"><a class="lk" href="#/homes?stage=launch">See new launches</a></p>
    </div></section>` + cta('Interested in an upcoming launch? Tell us which one.', { button: 'Talk to an advisor', title: 'Register my interest in a launch', msg: 'I would like to register an EOI for an upcoming launch.' });

    v.addEventListener('click', onClick);
    sync(v);
    // The step being read decides what the drawing shows
    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver(es => es.forEach(e => {
        if (!e.isIntersecting) return;
        const s = +e.target.dataset.s;
        if (s !== state.step) { state.step = s; sync(v); }
      }), { rootMargin: '-45% 0px -45% 0px' });
      $$('.eoisteps > li', v).forEach(li => io.observe(li));
      const near = new IntersectionObserver(es => { if (es[0].isIntersecting) { near.disconnect(); startGl(v); } }, { rootMargin: '600px 0px' });
      near.observe($('#eoi-journey', v));
    }
    return 'Expression of interest';
  }

  function onClick(e) {
    const v = e.currentTarget, t = e.target;
    const k = t.closest('[data-eoik]');
    if (k) {
      const x = TYPES.find(y => y.k === k.dataset.eoik); state.mode = x.mode; state.paid = x.paid; state.step = 1; sync(v);
      $('#eoi-journey', v).scrollIntoView({ behavior: reduce ? 'auto' : 'smooth' });
      return;
    }
    const m = t.closest('[data-eoimode]'); if (m) { state.mode = m.dataset.eoimode; sync(v); return; }
    const p = t.closest('[data-eoipaid]'); if (p) { state.paid = p.dataset.eoipaid === 'true'; sync(v); }
  }

  // Each render replaces the page, so the listener goes with the old view; a new one is added per render.
  P.add('eoi', v => { v.removeEventListener('click', onClick); return page(v); });
  if (/^#\/eoi(\?|$)/.test(location.hash) && window.BLRoute) window.BLRoute();
})();
