// What Our Clients Say (BL-016R): up to three published, consented client entries; the section stays hidden without them.
(() => {
  const {esc, $} = window.BLUI;
  const C = window.BL_CONFIG || {}, host = $('#stories');
  function item(r) {
    const story = r.dilemma && r.advice && r.outcome;
    return `<article class="bl-case"><blockquote>“${esc(r.quote)}”</blockquote>
      <p class="bl-by">${esc(r.byline)}</p>
      ${story ? `<details><summary>Read the story</summary><dl>
        ${[['The choice',r.dilemma],['Our advice',r.advice],['What happened',r.outcome]].map(([k,v]) =>
          `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}
      </dl></details>` : ''}</article>`;
  }
  let version = 0;
  async function refresh() {
    const token = ++version;
    let rows = [];
    try {
      if (C.previewOnly || !C.url || !C.key) return;
      const res = await fetch(C.url + '/rest/v1/client_stories?select=id,byline,quote,dilemma,advice,outcome,position,state&state=eq.published&order=position.asc,id.asc&limit=3',
        {headers:{apikey:C.key},cache:'no-store'});
      if (res.ok) rows = (await res.json()).filter(r => r.state === 'published' && r.quote && r.byline);
    } catch { /* Never substitute unapproved or fictional experiences. */ }
    if (token !== version) return;
    host.hidden = !rows.length;
    host.setAttribute('aria-hidden', String(host.hidden));
    host.innerHTML = rows.length ? `<div class="wrap"><h2 class="h-xl" id="stories-h">What Our Clients Say.</h2>${rows.map(item).join('')}</div>` : '';
  }

  async function manage(box, sb, canApprove) {
    const table = () => sb.from('client_stories');
    const {data, error} = await table().select('id,byline,quote,dilemma,advice,outcome,position,state,permission,updated_at').order('position').order('updated_at',{ascending:false});
    if (!box.isConnected) return;
    if (error) { box.textContent = 'Could not load client stories. Check access and the client stories migration.'; return; }
    const buttons = r => {
      const names = r.state === 'published' ? ['withdrawn'] : r.state === 'review'
        ? [...(canApprove ? ['published'] : []), 'draft','withdrawn'] : ['edit',...(r.state === 'draft' && r.permission ? ['review'] : [])];
      return names.map(k => `<button class="lk" type="button" data-action="${k}" data-id="${esc(r.id)}">${({edit:'Edit',review:'Submit for review',published:'Approve and publish',withdrawn:'Withdraw permission',draft:'Return to draft'})[k]}</button>`).join('');
    };
    box.innerHTML = `<div class="bl-actions"><h2 class="h-m">Client experiences</h2><button class="btn" data-action="edit">New draft</button></div>
      <p class="mute">Use client-approved wording and attribution. A different approver publishes. The first three published entries appear in display order.</p>
      <p role="status" tabindex="-1"></p><div data-editor></div>
      ${data.map(r => `<div class="cpanel"><b>${esc(r.state)} · Order ${r.position} · ${r.permission?'Permission recorded':'Permission needed'}</b>${item(r)}<div class="bl-actions">${buttons(r)}</div></div>`).join('')}`;
    const msg = $('[role=status]',box), editor = $('[data-editor]',box);
    let busy = false;
    async function write(r, values) {
      if (busy) return;
      busy = true; msg.textContent = 'Saving…';
      const query = r ? table().update(values).eq('id',r.id).eq('updated_at',r.updated_at) : table().insert(values);
      const result = await query.select('id').maybeSingle();
      busy = false;
      if (result.error || !result.data) {
        msg.textContent = result.error?.message || 'This entry changed. Reload before editing.'; msg.focus(); return;
      }
      refresh(); manage(box,sb,canApprove);
    }
    box.onclick = e => {
      const b = e.target.closest('button[data-action]'); if (!b || busy) return;
      const r = data.find(x => x.id === b.dataset.id), action = b.dataset.action;
      if (action === 'cancel') { editor.innerHTML = ''; return; }
      if (action !== 'edit') {
        if (!r || (action === 'withdrawn' && !confirm('Remove this entry from the website and clear permission?'))) return;
        return write(r,{state:action});
      }
      const fields = [['byline','Public attribution',80],['quote','Exact testimonial',500],['dilemma','The choice',400],['advice','Our advice',400],['outcome','What happened',400]];
      editor.innerHTML = `<form class="cpanel"><p>For a testimonial alone leave the last three text boxes blank. For a full story complete all three.</p>
        ${fields.map(([key,title,n],i) => `<label class="inp ta"><span>${title}</span><textarea name="${key}" rows="2" maxlength="${n}" ${i<2?'required':''}>${esc(r?.[key] || '')}</textarea></label>`).join('')}
        <label class="inp"><span>Display order</span><input name="position" type="number" min="1" max="999" required value="${r?.position || 1}"></label>
        <label class="consent"><input name="permission" type="checkbox"><span>I have recorded permission for this exact wording and attribution.</span></label>
        <div class="bl-actions"><button class="btn">Save draft</button><button type="button" class="lk" data-action="cancel">Cancel</button></div></form>`;
      $('textarea',editor).focus();
      $('form',editor).onsubmit = ev => {
        ev.preventDefault();
        const f = ev.target.elements;
        const values = Object.fromEntries(fields.map(([key])=>[key,f[key].value.trim()]));
        if ([values.dilemma,values.advice,values.outcome].filter(Boolean).length % 3) {
          msg.textContent = 'Complete the three story fields or leave all three blank.'; msg.focus(); return;
        }
        write(r,{...values,position:+f.position.value,permission:f.permission.checked,state:'draft'});
      };
    };
  }
  window.BLClients = {manage,refresh};
  refresh();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
  window.addEventListener('hashchange', () => { if (!$('#home-view').hidden) refresh(); });
})();
