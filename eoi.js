/* What an EOI is: a sheet that opens from any button with data-eoi (new launches on the Homes page,
   property pages taking EOIs, the account's EOI section). One place for the explainer; no page of its own. */
(() => {
  const U = window.BLUI;
  if (!U) return;
  const { $ } = U;

  const TYPES = [
    ['Online, non-paid', 'A one-time password (OTP) from the developer', 'Nothing is paid'],
    ['Online, paid', 'An OTP, then payment through the developer’s secure link', 'An EOI token amount, paid to the developer'],
    ['Offline, non-paid', 'The developer’s form and a cancelled, non-bankable cheque, collected by an advisor', 'Nothing is debited; the cheque is never encashed'],
    ['Offline, paid', 'The developer’s form and a bankable cheque, collected by an advisor', 'An EOI token amount, by cheque in the developer’s name'],
  ];
  const STEPS = [
    ['Share your interest', 'Tell us the project and the configuration you want. An advisor calls you to register it with the developer.'],
    ['Complete verification', 'For an online EOI, you confirm with the developer’s OTP and, if it is paid, its payment link. For an offline EOI, an advisor meets you to complete the form and collect the cheque.'],
    ['Prepare for launch', 'Before launch day, we agree your criteria with you: configuration, Vaastu, floor and view, budget and your best alternatives.'],
    ['Choose on launch day', 'Your advisor stays with you through unit selection, so you can secure the home you planned for without a rushed decision.'],
  ];

  const body = () => `
    <p class="eoil">Before a new project opens to the public, the developer invites expressions of interest (EOIs). An EOI places you ahead in the queue for the most sought-after units and often unlocks early launch pricing.</p>
    <h3>Four formats</h3>
    <table class="eoit"><caption class="sr">The four EOI formats</caption>
      <thead><tr><th scope="col">Format</th><th scope="col">How you confirm</th><th scope="col">Payment</th></tr></thead>
      <tbody>${TYPES.map(([n, c, p]) => `<tr><th scope="row">${n}</th><td data-l="How you confirm">${c}</td><td data-l="Payment">${p}</td></tr>`).join('')}</tbody>
    </table>
    <h3>How it works with Brickloop</h3>
    <ol class="eois">${STEPS.map(([t, d]) => `<li><b>${t}</b><span>${d}</span></li>`).join('')}</ol>
    <h3>Two things to know</h3>
    <ul class="eoin">
      <li><b>An EOI is not a commitment to buy.</b> If the final price or availability does not suit you, you are under no obligation to book a unit.</li>
      <li><b>Your money goes only to the developer.</b> Every payment and bankable cheque is made out to the developer, never to an advisor or to Brickloop. If you do not proceed, it is refunded under the developer’s launch policy.</li>
    </ul>
    <p class="eoix">You can step back at any stage. Tell your advisor you are no longer interested and we close your EOI, with no further calls or messages about it.</p>
    <p class="eoia"><button type="button" class="btn" data-lead="callback" data-title="Register my interest in a launch" data-msg="I would like to register an EOI for an upcoming launch.">Talk to an advisor</button></p>`;

  let dlg, from = null;
  function open(el) {
    if (!dlg) {
      document.body.insertAdjacentHTML('beforeend', `<dialog class="eoish" aria-labelledby="eoi-h">
        <div class="lshead"><h2 id="eoi-h">What is an EOI?</h2><button type="button" class="lsx">Close</button></div><div class="lsbody">${body()}</div></dialog>`);
      dlg = $('.eoish');
      $('.lsx', dlg).addEventListener('click', () => dlg.close());
      dlg.addEventListener('click', e => { if (e.target === dlg || e.target.closest('[data-lead]')) dlg.close(); });
      dlg.addEventListener('close', () => { document.documentElement.classList.remove('lsopen'); from && from.isConnected && !$('dialog[open]') && from.focus(); });
    }
    from = el || document.activeElement;
    document.documentElement.classList.add('lsopen');
    dlg.showModal();
    $('.lsbody', dlg).scrollTop = 0;
    $('.lsx', dlg).focus();
  }
  document.addEventListener('click', e => { const t = e.target.closest('[data-eoi]'); if (t) { e.preventDefault(); open(t); } });
  window.BLEoi = { open };

  // Old links to the EOI page land on the new launches, with the explainer open.
  const old = () => {
    if (!/^#\/eoi(\?|$)/.test(location.hash)) return;
    history.replaceState(history.state, '', '#/homes?stage=launch');
    window.BLRoute && window.BLRoute();
    setTimeout(() => open(null), 0);
  };
  window.addEventListener('hashchange', old);
  old();
})();
