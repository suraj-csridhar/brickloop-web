/* Section 9D (23 Dec 2026): saved homes.
   - Anyone can save a home with the Save toggle on a card or a property page. Saved homes are the visitor's own list,
     apart from The Brickloop Selection (our editorial shortlist) and from any EOI.
   - Guests: only the listing ids are kept, on this device (localStorage). If the browser will not keep them, they last
     for this tab, or this visit, and the page says so. Clear saved homes empties the device list.
   - Signed in: the account's list (shortlist_items; each account reads and changes only its own rows, and only published
     homes can be added). When someone signs in with homes saved on the device, we ask before adding them to the account;
     duplicates are skipped, account saves are kept, and the device list is cleared once the add succeeds. On sign-out the
     account list is dropped from the page, so the next person on the device sees only the device list.
   - Opening Saved homes reads current prices and availability. A home no longer published shows as no longer listed, with
     nothing else about it, and can be removed.
   - Saving never sends an enquiry, contacts a developer, creates a CRM lead or signs anyone up for marketing. */
(() => {
  const C = window.BL_CONFIG || {};
  const RV = () => window.BLReviewCore;
  const esc = t => String(t == null ? '' : t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const listing = id => (window.BLUI && window.BLUI.byId(id)) || ((window.BL && window.BL.listings) || []).find(l => l.id === id) || null;
  const KEY = 'bl-saved-homes';

  /* ---------- Where guest saves live ---------- */
  let mode = 'device', memory = [];
  const store = (() => {
    const can = s => { try { const k = '__bl_t'; s.setItem(k, '1'); s.removeItem(k); return true; } catch (e) { return false; } };
    try { if (can(window.localStorage)) return window.localStorage; } catch (e) { /* blocked */ }
    try { if (can(window.sessionStorage)) { mode = 'tab'; return window.sessionStorage; } } catch (e) { /* blocked */ }
    mode = 'visit'; return null;
  })();
  const clean = xs => RV() ? RV().cleanIds(xs) : (Array.isArray(xs) ? xs : []);
  function readGuest() {
    if (!store) return memory.slice();
    try { const x = JSON.parse(store.getItem(KEY) || '{}'); return clean(x.ids); } catch (e) { return []; }
  }
  function writeGuest(ids) {
    ids = clean(ids);
    if (!store) { memory = ids; return true; }
    try { store.setItem(KEY, JSON.stringify({ v: 1, ids })); return true; }
    catch (e) { mode = 'visit'; memory = ids; return false; }
  }

  /* ---------- The account's list ---------- */
  let acct = null; // { sb, uid, ids: Set | null }
  let offer = false; // ask before adding device saves to the account
  async function loadAcct() {
    if (!acct) return;
    const { data, error } = await acct.sb.from('shortlist_items').select('project_id, created_at').order('created_at', { ascending: false });
    if (error) throw error;
    acct.ids = new Set((data || []).map(r => r.project_id));
  }
  async function setAccount(a) {
    if (!a) { acct = null; offer = false; refresh(); return; }
    if (acct && acct.uid === a.uid) return;
    acct = { sb: a.sb, uid: a.uid, ids: null };
    try { await loadAcct(); } catch (e) { acct.ids = new Set(); }
    const plan = RV() ? RV().mergePlan(readGuest(), [...acct.ids], published()) : { add: [], already: [] };
    offer = plan.add.length > 0;
    if (!offer && plan.already.length) writeGuest(readGuest().filter(id => !plan.already.includes(id)));
    refresh();
  }
  const published = () => ((window.BLUI && window.BLUI.L) || (window.BL && window.BL.listings) || []).filter(l => l.live !== false).map(l => l.id);
  async function merge() {
    if (!acct) return { added: 0 };
    const plan = RV().mergePlan(readGuest(), [...(acct.ids || [])], published());
    if (plan.add.length) {
      const { error } = await acct.sb.from('shortlist_items').upsert(plan.add.map(project_id => ({ project_id })), { onConflict: 'user_id,project_id', ignoreDuplicates: true });
      if (error) throw error;
    }
    writeGuest(readGuest().filter(id => !plan.clearAfter.includes(id)));
    await loadAcct();
    offer = false; refresh();
    return { added: plan.add.length, kept: plan.keep.length };
  }
  function decline() { offer = false; refresh(); }

  /* ---------- One list, whoever is looking ---------- */
  const ids = () => acct && acct.ids ? [...acct.ids] : readGuest();
  const has = id => ids().includes(id);
  let last = null; // the last change, for Undo
  async function set(id, on) {
    if (acct) {
      if (!acct.ids) await loadAcct();
      const { error } = on ? await acct.sb.from('shortlist_items').insert({ project_id: id })
        : await acct.sb.from('shortlist_items').delete().eq('project_id', id).eq('user_id', acct.uid);
      if (error) throw error;
      on ? acct.ids.add(id) : acct.ids.delete(id);
    } else {
      const g = readGuest().filter(x => x !== id);
      writeGuest(on ? [id, ...g] : g);
    }
  }
  async function toggle(id) {
    const on = !has(id);
    await set(id, on);
    last = { id, on };
    refresh();
    const l = listing(id), name = l ? l.name : 'This home';
    say(on ? `Saved ${name}.` : `Removed ${name}.`, true);
    return on;
  }
  async function undo() {
    if (!last) return;
    const { id, on } = last; last = null;
    await set(id, !on); refresh();
    say(on ? 'Save undone.' : 'Home restored to your saved list.');
  }
  function clearAll() {
    const had = readGuest();
    writeGuest([]);
    last = null; refresh();
    say(had.length ? 'Saved homes cleared from this device.' : 'Nothing was saved on this device.');
  }

  /* ---------- What the page shows ---------- */
  // A live message for screen readers and sighted visitors alike, with Undo after a save or removal.
  function say(text, withUndo) {
    let r = $('#svdLive');
    if (!r) { document.body.insertAdjacentHTML('beforeend', '<div class="svdlive" id="svdLive" role="status" aria-live="polite"></div>'); r = $('#svdLive'); }
    r.innerHTML = `<span>${esc(text)}</span>${withUndo ? ' <button type="button" class="lk" data-saveh-undo>Undo</button>' : ''}`;
    r.hidden = false;
    clearTimeout(say.t); say.t = setTimeout(() => { r.hidden = true; }, 8000);
  }
  // The toggle: one button, its pressed state saying whether the home is saved; the name stays in its label.
  const button = l => `<button class="svh" type="button" data-saveh="${esc(l.id)}" aria-pressed="${has(l.id)}" aria-label="Save ${esc(l.name)}">${has(l.id) ? 'Saved' : 'Save'}</button>`;
  function refresh() {
    const now = new Set(ids());
    $$('[data-saveh]').forEach(b => { const on = now.has(b.dataset.saveh); b.setAttribute('aria-pressed', on); b.textContent = on ? 'Saved' : 'Save'; });
    $$('[data-saved-count]').forEach(x => { x.textContent = now.size ? String(now.size) : ''; x.hidden = !now.size; });
    $$('.svd[data-live]').forEach(el => draw(el, el._current));
  }
  const modeText = () => acct ? 'Saved to your account. Only you can see this list.'
    : mode === 'device' ? 'Saved on this device only. Sign in if you want them on your other devices too.'
    : mode === 'tab' ? 'This browser is not keeping data, so these saves last only while this tab is open.'
    : 'This browser is not keeping data, so these saves last only until you leave this page.';
  // Current prices and availability, read when Saved homes opens. Unpublished homes are not returned, so they show only as no longer listed.
  async function current(list) {
    if (!list.length) return new Map();
    if (C.previewOnly === true || !C.url || !C.key || window.BL_SAVED_FIXTURE) {
      const fx = window.BL_SAVED_FIXTURE;
      return new Map(list.map(id => [id, fx ? fx[id] || null : listing(id)]).filter(([, v]) => v));
    }
    try {
      const q = `${C.url}/rest/v1/projects?select=id,name,locality,micro_market,price_label,construction_status,possession,is_sample&listing_state=eq.published&id=in.(${list.map(encodeURIComponent).join(',')})&apikey=${encodeURIComponent(C.key)}`;
      const res = await fetch(q); if (!res.ok) throw new Error(res.status);
      const rows = await res.json();
      return new Map(rows.map(r => [r.id, { id: r.id, name: r.name, loc: r.locality, mm: r.micro_market, price: r.price_label || 'Price on request', status: r.construction_status || '', poss: r.possession || '', sample: r.is_sample }]));
    } catch (e) {
      return new Map(list.map(id => [id, listing(id)]).filter(([, v]) => v)); // as loaded with the page
    }
  }
  let picks = [];
  function draw(el, cur) {
    el._current = cur;
    const list = ids(), MAX = RV() ? RV().MAX_COMPARE : 3;
    picks = picks.filter(id => list.includes(id) && cur && cur.get(id));
    const row = id => {
      const l = cur && cur.get(id);
      if (!l) return `<li class="svd-gone"><span>A home you saved is no longer listed.</span><button type="button" class="lk" data-saveh-rm="${esc(id)}">Remove</button></li>`;
      const on = picks.includes(id);
      return `<li><div><a href="#home/${esc(id)}">${esc(l.name)}</a><span class="mute">${[l.loc, l.price, l.status].filter(Boolean).map(esc).join(' · ')}${l.sample !== false ? ' · Sample' : ''}</span></div>
        <label class="svd-cmp"><input type="checkbox" data-saveh-pick="${esc(id)}"${on ? ' checked' : ''}${!on && picks.length >= MAX ? ' disabled' : ''}><span>Compare</span></label>
        <button type="button" class="lk" data-saveh-rm="${esc(id)}" aria-label="Remove ${esc(l.name)}">Remove</button></li>`;
    };
    const guestN = readGuest().length;
    el.innerHTML = `${offer ? `<div class="svd-offer" role="group" aria-labelledby="svdOffer"><p id="svdOffer"><b>You saved ${guestN} ${guestN === 1 ? 'home' : 'homes'} on this device before signing in.</b> Add ${guestN === 1 ? 'it' : 'them'} to your account?</p>
        <div class="bl-actions"><button class="btn" type="button" data-saveh-merge>Add to my account</button><button class="lk" type="button" data-saveh-keep>Keep on this device only</button></div></div>` : ''}
      <p class="svd-mode">${esc(modeText())}</p>
      ${list.length ? `<ul class="svdl">${list.map(row).join('')}</ul>
        <div class="bl-actions"><a class="btn" href="#/compare/${picks.map(encodeURIComponent).join(',')}"${picks.length < 2 ? ' aria-disabled="true" data-off' : ''}>${picks.length < 2 ? `Pick 2 or ${MAX} to compare` : `Compare ${picks.length}`}</a>
        ${acct ? '' : '<button type="button" class="lk" data-saveh-clear>Clear saved homes</button>'}</div>`
        : `<p class="mute">No saved homes yet. Use Save on any home to keep it here.</p>`}
      <p class="fine dk">Saving a home sends Brickloop nothing: no enquiry, no call, no message and no contact with a developer. It is separate from The Brickloop Selection.</p>`;
  }
  async function render(el) {
    if (!el) return;
    el.classList.add('svd'); el.dataset.live = '1';
    draw(el, null);
    const cur = await current(ids());
    if (el.isConnected) draw(el, cur);
  }
  function page(v) {
    const P = window.BLPages && window.BLPages.parts;
    v.innerHTML = (P ? P.hero('Saved homes', 'Homes you’ve <em>saved.</em>', 'Your own list, to come back to and compare. Prices and availability are checked each time you open it.', 'tight') : '')
      + '<section class="sec"><div class="wrap"><div id="svdPage"></div></div></section>';
    render($('#svdPage', v));
    return 'Saved homes';
  }

  document.addEventListener('click', async e => {
    const t = e.target;
    const b = t.closest('[data-saveh]');
    if (b) { e.preventDefault(); e.stopPropagation(); b.disabled = true; try { await toggle(b.dataset.saveh); } catch (err) { say('We could not change your saved homes just now. Please try again.'); } b.disabled = false; return; }
    const rm = t.closest('[data-saveh-rm]');
    if (rm) { try { await set(rm.dataset.savehRm, false); last = { id: rm.dataset.savehRm, on: false }; refresh(); say('Removed from your saved homes.', true); } catch (err) { say('We could not remove that just now.'); } return; }
    if (t.closest('[data-saveh-undo]')) { try { await undo(); } catch (err) { say('We could not undo that just now.'); } return; }
    if (t.closest('[data-saveh-clear]')) { clearAll(); return; }
    if (t.closest('[data-saveh-merge]')) { try { const r = await merge(); say(`Added ${r.added} ${r.added === 1 ? 'home' : 'homes'} to your account.`); } catch (err) { say('We could not add them just now. They are still saved on this device.'); } return; }
    if (t.closest('[data-saveh-keep]')) { decline(); return; }
  });
  document.addEventListener('change', e => {
    const p = e.target.closest('[data-saveh-pick]'); if (!p) return;
    const id = p.dataset.savehPick, MAX = RV() ? RV().MAX_COMPARE : 3;
    picks = p.checked ? [...picks.filter(x => x !== id), id].slice(0, MAX) : picks.filter(x => x !== id);
    const el = p.closest('.svd'); if (el) { draw(el, el._current); const again = $(`[data-saveh-pick="${CSS && CSS.escape ? CSS.escape(id) : id}"]`, el); again && again.focus(); }
  });

  addEventListener('hashchange', () => { const r = $('#svdLive'); if (r) r.hidden = true; });
  window.BLSaved = { ids, has, toggle, undo, clear: clearAll, button, render, page, setAccount, merge, decline, refresh, mode: () => mode, offer: () => offer };
})();
