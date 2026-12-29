// Customer material stays separate from illustrative lifestyle stories.
// BL-021: testimonials are client_stories rows. Only published entries with recorded consent reach the site;
// featured ones come first, then the rest, in display order.
// BL-022: a property page also shows the testimonials linked to that home, in the same order.
// BL-029: the homepage links to every published testimonial (#/experiences) when there are more than it shows,
// the property section says Brickloop advised and did not build the home, and consent is renewed for new wording.
// Visitors read with the public key only; the row rules give them published, consented entries and no consent details.
(() => {
  const {esc, $} = window.BLUI;
  const C = window.BL_CONFIG || {}, host = $('#stories');
  const BUCKET = 'listing-images';
  const SERVICES = [['home_search', 'Finding a home'], ['new_launch', 'New launch and EOI'], ['quote_check', 'Checking a quote'],
    ['land', 'Land and joint development'], ['leasing', 'Office leasing']];
  const SERVICE = Object.fromEntries(SERVICES);
  const STATE = {draft: 'Draft', review: 'Waiting for approval', published: 'Published', archived: 'Archived'};
  const photoUrl = p => `${C.url}/storage/v1/object/public/${BUCKET}/${String(p).split('/').map(encodeURIComponent).join('/')}`;
  const month = d => {
    const t = d && new Date(d + 'T00:00:00');
    return t && !isNaN(t) ? t.toLocaleDateString('en-IN', {month: 'long', year: 'numeric'}) : '';
  };

  // The public card. Also used in the console list and the preview, so staff see what visitors will see.
  // opt.here: on the property's own page, so the property name is left out.
  function item(r, src, opt = {}) {
    const story = r.dilemma && r.advice && r.outcome;
    const pic = src || (r.photo_path && C.url ? photoUrl(r.photo_path) : '');
    const about = [SERVICE[r.service], !opt.here && r.project && r.project.name, month(r.given_on)].filter(Boolean);
    return `<article class="bl-case${pic ? ' has-pic' : ''}">${pic ? `<img class="bl-face" src="${esc(pic)}" alt="" loading="lazy" width="96" height="96">` : ''}
      <div><blockquote>“${esc(r.quote)}”</blockquote>
      <p class="bl-by">${esc(r.byline)}${about.length ? `<span class="bl-about">${esc(about.join(' · '))}</span>` : ''}</p>
      ${story ? `<details><summary>Read the story</summary><dl>
        ${[['The choice',r.dilemma],['Our advice',r.advice],['What happened',r.outcome]].map(([k,v]) =>
          `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}
      </dl></details>` : ''}</div></article>`;
  }

  const PUBLIC = 'id,byline,quote,dilemma,advice,outcome,position,state,photo_path,service,given_on,featured,project:projects(name)';
  const OLDER = 'id,byline,quote,dilemma,advice,outcome,position,state';
  let version = 0;
  async function refresh() {
    const token = ++version;
    let rows = [], total = 0;
    try {
      if (C.previewOnly || !C.url || !C.key) return;
      const get = (cols, order) => fetch(`${C.url}/rest/v1/client_stories?select=${cols}&state=eq.published&order=${order}&limit=3`,
        {headers:{apikey:C.key,Prefer:'count=exact'},cache:'no-store'});
      let res = await get(PUBLIC, 'featured.desc,position.asc,id.asc');
      if (!res.ok) res = await get(OLDER, 'position.asc,id.asc'); // A database without BL-021 yet.
      if (res.ok) {
        rows = (await res.json()).filter(r => r.state === 'published' && r.quote && r.byline);
        const range = res.headers && res.headers.get ? res.headers.get('content-range') : '';
        total = +(/\/(\d+)$/.exec(range || '') || [])[1] || 0;
      }
    } catch { /* Never substitute unapproved or fictional experiences. */ }
    if (token !== version) return;
    host.hidden = !rows.length;
    host.setAttribute('aria-hidden', String(host.hidden));
    host.innerHTML = rows.length ? `<div class="wrap"><p class="eyebrow dk">Client experiences</p><h2 class="h-xl">In their own words.</h2>${rows.map(r => item(r)).join('')}${more(total, rows.length)}</div>` : '';
  }
  // BL-029: a quiet link to the rest, only when more are published than the homepage shows.
  const more = (total, shown) => total > shown
    ? `<p class="bl-more"><a class="lk" href="#/experiences">All client experiences (${total})</a></p>` : '';

  // BL-022: the testimonials linked to the home on screen. app.js leaves an empty, hidden #p-said slot on every
  // property page and calls this; it runs again when this file arrives after the page was drawn.
  let propVersion = 0;
  async function prop() {
    const slot = document.getElementById('p-said'), id = slot && slot.dataset.project;
    if (!slot || !id) return;
    const token = ++propVersion;
    let rows = [];
    try {
      if (!C.previewOnly && C.url && C.key) {
        const res = await fetch(`${C.url}/rest/v1/client_stories?select=${PUBLIC},project_id&state=eq.published&project_id=eq.${encodeURIComponent(id)}&order=featured.desc,position.asc,id.asc&limit=3`,
          {headers:{apikey:C.key},cache:'no-store'});
        // A database without BL-021 has no project link: the page simply shows none.
        if (res.ok) rows = (await res.json()).filter(r => r.state === 'published' && r.quote && r.byline && r.project_id === id);
      }
    } catch { /* Never substitute unapproved or fictional experiences. */ }
    if (token !== propVersion || !slot.isConnected) return;
    slot.hidden = !rows.length;
    slot.innerHTML = rows.length ? `<p class="eyebrow dk">Client experiences</p><h2 class="h-m" id="p-said-h">In their own words.</h2><p class="bl-scope">About Brickloop’s advice. Brickloop did not develop or build this home and does not guarantee it.</p>${rows.map(r => item(r, '', {here: true})).join('')}` : '';
  }

  // BL-029: every published testimonial, on #/experiences. pages.js draws the page with an empty #xp-all slot and
  // calls this; it runs again when this file arrives after the page was drawn. Same public fields and order as the homepage.
  let allVersion = 0;
  async function all() {
    const slot = document.getElementById('xp-all');
    if (!slot) return;
    const token = ++allVersion;
    let rows = [], failed = false;
    try {
      if (C.previewOnly || !C.url || !C.key) failed = true;
      else {
        const res = await fetch(`${C.url}/rest/v1/client_stories?select=${PUBLIC}&state=eq.published&order=featured.desc,position.asc,id.asc&limit=60`,
          {headers:{apikey:C.key},cache:'no-store'});
        if (res.ok) rows = (await res.json()).filter(r => r.state === 'published' && r.quote && r.byline);
        else failed = true;
      }
    } catch { failed = true; /* Never substitute unapproved or fictional experiences. */ }
    if (token !== allVersion || !slot.isConnected) return;
    slot.innerHTML = rows.length ? rows.map(r => item(r)).join('')
      : `<p class="mute">${failed ? 'Client experiences could not be loaded just now. Please try again later.' : 'No client experiences are published yet.'}</p>`;
  }

  // Square photograph, at most 480 px, WebP where the browser can make it.
  async function squarePhoto(file) {
    const img = await createImageBitmap(file, {imageOrientation: 'from-image'});
    const w0 = img.width, h0 = img.height, side = Math.min(w0, h0), out = Math.min(480, side);
    const c = document.createElement('canvas'); c.width = c.height = out;
    c.getContext('2d').drawImage(img, (w0 - side) / 2, (h0 - side) / 2, side, side, 0, 0, out, out);
    const as = (t, q) => new Promise(ok => c.toBlob(ok, t, q));
    const b = await as('image/webp', 0.82);
    return b && b.type === 'image/webp' ? b : as('image/jpeg', 0.86);
  }
  const uuid = () => crypto.randomUUID ? crypto.randomUUID()
    : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, c => (c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> c / 4).toString(16));

  // opt: {boss: Super Admin, me: user id}. Super Admin, Content Manager and Sales (identical team access since BL-028).
  async function manage(box, sb, opt = {}) {
    const boss = !!opt.boss, me = opt.me;
    const table = () => sb.from('client_stories');
    const COLS = 'id,byline,quote,dilemma,advice,outcome,position,state,permission,updated_at,photo_path,service,project_id,given_on,featured';
    const rows = cols => table().select(cols).order('featured', {ascending: false}).order('position').order('updated_at', {ascending: false});
    // BL-028 adds review_note (why a testimonial was returned); an older database answers without it.
    const listed = rows(COLS + ',review_note').then(x => x.error && /review_note/.test(x.error.message || '') ? rows(COLS) : x);
    const [list, staff, homes] = await Promise.all([
      listed,
      sb.rpc('testimonial_staff_details'),
      sb.from('projects').select('id,name,listing_state').order('name'),
    ]);
    if (!box.isConnected) return;
    if (list.error || staff.error) {
      box.textContent = /does not exist|schema cache|column|function/i.test((list.error || staff.error).message || '')
        ? 'Testimonials need the BL-021 database change. Ask a Super Admin to apply it.'
        : 'Could not load testimonials. Check your access and refresh.';
      return;
    }
    const extra = Object.fromEntries((staff.data || []).map(x => [x.id, x]));
    const projects = (homes.data || []).filter(p => p.listing_state !== 'delisted');
    const pname = id => (homes.data || []).find(p => p.id === id)?.name;
    const data = list.data.map(r => ({...r, ...extra[r.id], project: r.project_id ? {name: pname(r.project_id)} : null}));
    const when = t => t ? new Date(t).toLocaleDateString('en-IN', {day: 'numeric', month: 'short', year: 'numeric'}) : '';

    const actions = r => {
      const a = [];
      if (r.state === 'draft') {
        a.push(['edit', 'Edit']);
        if (r.permission) a.push(['review', 'Submit for approval']);
        a.push(['archived', 'Archive']);
      } else if (r.state === 'review') {
        if (boss && r.edited_by !== me) a.push(['published', 'Approve and publish']);
        a.push(r.edited_by === me ? ['draft', 'Take back to draft'] : ['return', 'Return for corrections'], ['archived', 'Archive']);
      } else if (r.state === 'published') {
        a.push(['draft', 'Unpublish'], ['archived', 'Archive']);
        if (boss) a.push(['order', 'Change order']);
      } else if (r.state === 'archived') {
        a.push(['draft', 'Restore to draft']);
      }
      if (boss && (r.state === 'draft' || r.state === 'published')) a.push(['feature', r.featured ? 'Remove from featured' : 'Feature']);
      if (r.permission) a.push(['withdraw', 'Client withdrew consent']);
      if (boss) a.push(['history', 'History']);
      // 29 Dec 2026: only a Super Admin deletes a testimonial for good, with its photograph
      if (boss && window.BLAcct && window.BLAcct.superDelete) a.push(['delete', 'Delete for good']);
      return a.map(([k, t]) => `<button class="lk${k === 'delete' ? ' danger' : ''}" type="button" data-action="${k}" data-id="${esc(r.id)}">${t}</button>`).join('');
    };
    const facts = r => [STATE[r.state] || r.state, r.featured ? 'Featured' : '', `Order ${r.position}`,
      r.permission ? `Consent recorded${r.consent_at ? ' ' + when(r.consent_at) : ''}${r.consent_note ? ': ' + r.consent_note : ''}` : 'Consent needed',
      r.state === 'review' && boss && r.edited_by === me ? 'You edited this, so another Super Admin publishes it' : '',
      r.state === 'draft' && r.review_note ? 'Returned: ' + r.review_note : '']
      .filter(Boolean).map(esc).join(' · ');
    const groups = ['review', 'draft', 'published', 'archived'].map(s => [s, data.filter(r => r.state === s)]).filter(g => g[1].length);

    box.innerHTML = `<div class="bl-actions"><h2 class="h-m">Testimonials</h2><button class="btn" data-action="edit">New testimonial</button></div>
      <p class="mute">Use the client's own words and the name they agreed to. Record consent before submitting. If you change the wording, name or photograph after consent, note how and when the client agreed to the new version. A Super Admin other than the last editor publishes. Up to three published testimonials show on the homepage: featured ones first, then the rest, by order.</p>
      <p role="status" tabindex="-1"></p><div data-editor></div>
      ${groups.length ? groups.map(([s, rows]) => `<h3 class="h-s">${STATE[s]} (${rows.length})</h3>` + rows.map(r =>
        `<div class="cpanel" data-row="${esc(r.id)}"><p><b>${facts(r)}</b></p>${item(r)}<div class="bl-actions">${actions(r)}</div><div data-inline></div></div>`).join('')).join('')
      : '<p class="mute">No testimonials yet.</p>'}`;
    const msg = $('[role=status]', box), editor = $('[data-editor]', box);
    const say = t => { msg.textContent = t; msg.focus(); };
    const dropFile = p => p ? Promise.resolve(sb.storage.from(BUCKET).remove([p])).catch(() => {}) : null;
    // BL-029: after consent is withdrawn the photograph must leave the public bucket. Storage answers an empty list,
    // not an error, when it removed nothing, so both count as a failure.
    const deleted = async p => {
      if (!p) return true;
      try { const x = await sb.storage.from(BUCKET).remove([p]); return !x.error && (x.data || []).length > 0; } catch { return false; }
    };
    const leftover = p => {
      const m = $('[role=status]', box);
      m.innerHTML = `Consent withdrawn and the testimonial archived, but its photograph could not be deleted. <button class="lk" type="button" data-retry>Try again</button>`;
      $('[data-retry]', m).onclick = async () => { if (await deleted(p)) { m.textContent = 'Photograph deleted.'; } else leftover(p); };
      m.focus();
    };
    let busy = false;

    async function write(r, values, after) {
      if (busy) return false;
      busy = true; msg.textContent = 'Saving…';
      const query = r ? table().update(values).eq('id', r.id).eq('updated_at', r.updated_at) : table().insert(values);
      const result = await query.select('id').maybeSingle();
      busy = false;
      if (result.error || !result.data) { say(result.error?.message || 'This testimonial changed. Reload before editing.'); return false; }
      if (after) await after();
      refresh(); await manage(box, sb, opt);
      return true;
    }

    function openEditor(r) {
      const v = r || {};
      const today = new Date().toISOString().slice(0, 10);
      const story = [['dilemma', 'The choice'], ['advice', 'Our advice'], ['outcome', 'What happened']];
      editor.innerHTML = `<form class="cpanel" novalidate>
        <h3 class="h-s">${r ? 'Edit testimonial' : 'New testimonial'}</h3>
        <label class="inp"><span>Client name, exactly as the client agreed: full name, first name or initials</span><input name="byline" maxlength="80" required value="${esc(v.byline || '')}"></label>
        <label class="inp ta"><span>Testimonial, in the client's exact words</span><textarea name="quote" rows="3" maxlength="500" required>${esc(v.quote || '')}</textarea></label>
        <label class="inp"><span>Service</span><select name="service" required><option value="">Choose</option>${SERVICES.map(([k, t]) => `<option value="${k}" ${v.service === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
        <label class="inp"><span>Testimonial date</span><input name="given_on" type="date" max="${today}" required value="${esc(v.given_on || '')}"></label>
        <label class="inp"><span>Property (optional)</span><select name="project_id"><option value="">None</option>${projects.map(p => `<option value="${esc(p.id)}" ${v.project_id === p.id ? 'selected' : ''}>${esc(p.name || p.id)}</option>`).join('')}</select></label>
        <div class="inp"><span>Photograph (optional)</span>${v.photo_path ? `<img class="bl-face" src="${esc(photoUrl(v.photo_path))}" alt="Current photograph" width="96" height="96"><label class="consent"><input name="nophoto" type="checkbox"><span>Remove this photograph</span></label>` : ''}
          <input name="photo" type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/*"></div>
        <details ${v.dilemma ? 'open' : ''}><summary>Full story (optional)</summary><p class="mute">Complete all three or leave all three blank.</p>
          ${story.map(([k, t]) => `<label class="inp ta"><span>${t}</span><textarea name="${k}" rows="2" maxlength="400">${esc(v[k] || '')}</textarea></label>`).join('')}</details>
        <label class="inp"><span>Display order (1 shows first)</span><input name="position" type="number" min="1" max="999" required value="${v.position || 1}"></label>
        <label class="consent"><input name="permission" type="checkbox"><span>The client has agreed to this exact wording, name and any photograph appearing on the Brickloop website.</span></label>
        <label class="inp"><span>How and when the client gave consent (staff only)</span><input name="consent_note" maxlength="300" value="${esc(v.consent_note || '')}" placeholder="For example: signed form, 2 Dec 2026, in the client folder"></label>
        <div class="bl-actions"><button class="btn">Save draft</button><button type="button" class="lk" data-form="preview">Preview</button><button type="button" class="lk" data-form="cancel">Cancel</button></div>
        <div data-preview></div></form>`;
      const form = $('form', editor), f = form.elements;
      $('input', form).focus();
      let picked = null;
      f.photo.onchange = () => { picked = f.photo.files[0] || null; };
      const read = () => ({
        byline: f.byline.value.trim(), quote: f.quote.value.trim(), service: f.service.value || null,
        given_on: f.given_on.value || null, project_id: f.project_id.value || null,
        dilemma: f.dilemma.value.trim(), advice: f.advice.value.trim(), outcome: f.outcome.value.trim(),
        position: +f.position.value, permission: f.permission.checked, consent_note: f.consent_note.value.trim(),
      });
      const problem = x => !x.byline ? 'Add the client name.' : !x.quote ? 'Add the testimonial.' : !x.service ? 'Choose the service.'
        : !x.given_on ? 'Add the testimonial date.' : x.given_on > today ? 'The testimonial date cannot be in the future.'
        : !(x.position >= 1 && x.position <= 999) ? 'Display order must be from 1 to 999.'
        : [x.dilemma, x.advice, x.outcome].filter(Boolean).length % 3 ? 'Complete the three story fields or leave all three blank.'
        : x.permission && !x.consent_note ? 'Note how and when the client gave consent.' : '';
      form.onclick = e => {
        const b = e.target.closest('[data-form]'); if (!b) return;
        if (b.dataset.form === 'cancel') { editor.innerHTML = ''; return; }
        const x = read(), gone = f.nophoto?.checked;
        const src = picked ? URL.createObjectURL(picked) : undefined;
        $('[data-preview]', form).innerHTML = `<p class="eyebrow dk">Preview: how it will look on the website</p>${item({...x,
          photo_path: gone ? null : v.photo_path, project: x.project_id ? {name: pname(x.project_id)} : null}, src)}`;
      };
      form.onsubmit = async ev => {
        ev.preventDefault();
        if (busy) return;
        const x = read(), bad = problem(x);
        if (bad) { say(bad); return; }
        // BL-029: consent covers the version the client saw. A new wording, name or photograph needs a new consent note.
        const reworded = r && ['byline', 'quote', 'dilemma', 'advice', 'outcome'].some(k => (v[k] || '') !== x[k]) || !!picked;
        if (r && v.permission && x.permission && reworded && x.consent_note === (v.consent_note || '')) {
          say('The wording, name or photograph changed. Note how and when the client agreed to the new version.'); return;
        }
        let uploaded = null;
        if (picked) {
          try {
            msg.textContent = 'Preparing the photograph…';
            const blob = await squarePhoto(picked);
            uploaded = `testimonials/${uuid()}.${blob.type === 'image/webp' ? 'webp' : 'jpg'}`;
            const up = await sb.storage.from(BUCKET).upload(uploaded, blob, {contentType: blob.type, upsert: false});
            if (up.error) { say('Could not upload the photograph: ' + up.error.message); return; }
          } catch { say('Could not read that photograph. Try a JPEG or PNG.'); return; }
        }
        const photo_path = uploaded || (f.nophoto?.checked ? null : v.photo_path || null);
        const old = v.photo_path && v.photo_path !== photo_path ? v.photo_path : null;
        const done = await write(r, {...x, photo_path, state: 'draft'}, () => dropFile(old));
        if (!done && uploaded) dropFile(uploaded);
      };
    }

    box.onclick = async e => {
      const b = e.target.closest('button[data-action]'); if (!b || busy) return;
      const r = data.find(x => x.id === b.dataset.id), action = b.dataset.action;
      if (action === 'edit') return openEditor(r);
      if (!r) return;
      if (action === 'feature') return write(r, {featured: !r.featured});
      if (action === 'delete') return window.BLAcct.superDelete('testimonial', r.id, async text => { refresh(); await manage(box, sb, opt); const m = $('[role=status]', box); if (m) { m.textContent = text; m.focus(); } });
      if (action === 'order') {
        const slot = $(`[data-row="${r.id}"] [data-inline]`, box);
        slot.innerHTML = `<form class="bl-actions"><label class="inp"><span>Display order (1 shows first)</span><input name="position" type="number" min="1" max="999" value="${r.position}"></label><button class="btn">Save order</button></form>`;
        $('form', slot).onsubmit = ev => {
          ev.preventDefault();
          const n = +ev.target.elements.position.value;
          if (!(n >= 1 && n <= 999)) { say('Display order must be from 1 to 999.'); return; }
          write(r, {position: n});
        };
        return;
      }
      if (action === 'withdraw') {
        if (!confirm('Take this testimonial off the website for good, archive it and delete its photograph?')) return;
        // A draft is withdrawn by archiving it in the same change (BL-029); other states archive by themselves.
        const photo = r.photo_path;
        let lost = false;
        const ok = await write(r, r.state === 'draft' ? {permission: false, state: 'archived'} : {permission: false},
          async () => { lost = !(await deleted(photo)); });
        if (ok && lost) leftover(photo);
        return;
      }
      if (action === 'history') { location.hash = '#/console/audit?area=client_stories&q=' + encodeURIComponent(r.byline || ''); return; }
      if (action === 'return') {
        const why = prompt('What needs correcting? The person who wrote it sees this beside the testimonial.');
        if (why === null) return;
        if (!why.trim()) { say('Say what needs correcting before returning the testimonial.'); return; }
        return write(r, {state: 'draft', review_note: why.trim().slice(0, 500)});
      }
      if (action === 'archived' && !confirm(r.state === 'published' ? 'Take this testimonial off the website and archive it?' : 'Archive this testimonial?')) return;
      if (action === 'draft' && r.state === 'published' && !confirm('Take this testimonial off the website? It goes back to draft with its wording and consent kept.')) return;
      write(r, {state: action});
    };
  }
  window.BLClients = {manage, refresh, prop, all, item, SERVICES};
  refresh();
  prop();
  all();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { refresh(); prop(); } });
  window.addEventListener('hashchange', () => { if (!$('#home-view').hidden) refresh(); });
})();
