/* Brickloop team console: project assessments (editors draft, approvers publish) and private second opinions
   (an advisor prepares, an approver shares with the buyer). Also the buyer's own second-opinion page.
   Every read and write goes through row-level security and the database actions; this file only draws forms. */
(() => {
  const U = window.BLUI, P = window.BLPages, AS = window.BLAssess;
  if (!U || !P || !AS) return;
  const { esc, $, $$, byId } = U;
  const A = () => window.BLAcct;
  const { CHECKS, AREAS, EV, FD, RC, SCOPE } = AS;

  /* ---------- Small form parts ---------- */
  const opt = (k, t, v) => `<option value="${esc(k)}"${String(v ?? '') === String(k) ? ' selected' : ''}>${esc(t)}</option>`;
  const fSel = (name, label, opts, v, attrs = '') => `<label class="inp"><span>${esc(label)}</span><select name="${name}" ${attrs}>${opts.map(([k, t]) => opt(k, t, v)).join('')}</select></label>`;
  const fIn = (name, label, v, type = 'text', attrs = '') => `<label class="inp"><span>${esc(label)}</span><input name="${name}" type="${type}" value="${esc(v ?? '')}" ${attrs}></label>`;
  const fTa = (name, label, v, attrs = '') => `<label class="inp wide"><span>${esc(label)}</span><textarea name="${name}" ${attrs}>${esc(v ?? '')}</textarea></label>`;
  const val = (root, name) => { const e = root.querySelector(`[name="${name}"]`); if (!e) return undefined; if (e.type === 'checkbox') return e.checked; const x = e.value.trim(); return x === '' ? null : x; };
  const dis = on => on ? '' : 'disabled';
  const STATE = { draft: 'Draft', submitted: 'Waiting for approval', returned: 'Returned for changes', approved: 'Approved and public', superseded: 'Replaced' };
  const OSTATE = { draft: 'Draft', submitted: 'Waiting for approval', returned: 'Returned for changes', shared: 'Shared with the buyer', withdrawn: 'Withdrawn' };
  const words = e => {
    const m = String((e && (e.message || e.details)) || e || '');
    if (/finding_awaiting_not_acceptable|opinion_awaiting_not_acceptable/.test(m)) return 'A finding still awaiting evidence cannot be marked acceptable.';
    if (/finding_na_reason/.test(m)) return 'Say why the check does not apply.';
    if (/assessment_findings_narrow|duplicate key.*narrow/.test(m)) return 'That tower, building, plot or unit already has a finding for this check.';
    if (/scope_ref/.test(m)) return 'Name the tower, building, plot or unit.';
    if (/assessments_project_id_phase_key|duplicate key.*assessments/.test(m)) return 'This project already has an assessment for that phase.';
    if (/^not ready: /.test(m)) return 'Not ready yet.';
    return A() ? A().nice(e) : m;
  };
  const problemsBox = list => list.length ? `<div class="aed-probs" role="status"><b>${list.length} ${list.length === 1 ? 'thing' : 'things'} to finish before approval</b><ul>${list.map(p => `<li>${esc(p)}</li>`).join('')}</ul></div>`
    : '<div class="aed-ok" role="status">Nothing missing. Ready to submit.</div>';
  const go = h => { if (location.hash === h) window.BLRoute(); else location.hash = h; };
  const canEdit = () => { const a = A(); return a.has('advisor') || a.has('listings_editor') || a.has('approver'); };
  const KIND_OF = { apartment: 'apartment', villa: 'villa', rowvilla: 'villa', villament: 'villa', plot: 'plot' };

  // Check-specific records kept in public wording (shown on the property page under the finding)
  const FACTS = {
    1: [['promoter', 'Promoter'], ['seller', 'Selling entity']],
    2: [['projects', 'Completed projects compared (name, promised and actual handover)', 'ta']],
    3: [['stage_observed', 'Stage observed'], ['possession_stated', 'Possession stated, and where']],
    4: [['rera_number', 'K-RERA number'], ['phase_registered', 'Phase registered'], ['stated_completion', 'Stated completion date'], ['source', 'Source'], ['applicability', 'If registration may not apply, why', 'ta']],
    5: [['documents', 'Documents reviewed', 'ta'], ['covers', 'Exactly which towers, buildings, floors or plots they cover', 'ta']],
    8: [['comparables', 'Comparables: date, stage, configuration, area basis, price, differences; mark weak ones', 'ta']],
    9: [['payee', 'Paid to'], ['amount', 'Amount'], ['payment_date', 'When'], ['refund', 'Refund conditions', 'ta'], ['deductions', 'Cancellation deductions', 'ta'], ['discrepancy', 'Written terms against what sales said', 'ta']],
    10: [['observed', 'Observed'], ['reported', 'Reported']],
    11: [['observed', 'Observed'], ['reported', 'Reported'], ['seasonal', 'Seasonal']],
    12: [['affected', 'Tower, side or unit affected'], ['observed_at', 'Date and time observed']],
  };
  const SPECIALIST = [3, 5, 6, 11];
  const EV_OPTS = Object.entries(EV), FD_OPTS = [['', 'Not yet assessed'], ...Object.entries(FD)];
  const SCOPE_OPTS = Object.entries(SCOPE);
  const COST_KIND = { base_price: 'Base price', mandatory_charge: 'Mandatory charge', tax: 'Tax, as quoted', parking: 'Parking', refundable_deposit: 'Refundable deposit', maintenance_advance: 'Maintenance advance', optional: 'Optional' };

  /* ================= Assessments tab ================= */
  async function assessTab(box, arg) {
    if (arg && arg.startsWith('v-')) return editor(box, arg.slice(2));
    const { sb } = A();
    const [pj, as, vs] = await Promise.all([
      sb.from('projects').select('id, name, home_type, sales_stage, listing_state, is_sample').order('name'),
      sb.from('assessments').select('*'),
      sb.from('assessment_versions').select('id, assessment_id, version_no, state, approved_at, updated_at'),
    ]);
    if (pj.error || as.error || vs.error) { box.innerHTML = `<p>${esc(words(pj.error || as.error || vs.error))}</p>`; return; }
    const projects = pj.data, focus = arg && projects.find(p => p.id === arg);
    const rows = as.data.filter(a => !focus || a.project_id === focus.id);
    const ver = a => vs.data.filter(v => v.assessment_id === a.id).sort((x, y) => y.version_no - x.version_no);
    const name = id => (projects.find(p => p.id === id) || { name: id }).name;
    box.innerHTML = `<div class="crow"><p class="mute">One assessment for each project phase. Editors save drafts and submit; an approver publishes. A published assessment stays public until its replacement is approved.</p></div>
      ${focus ? `<p><a class="lk" href="#/console/assess">All assessments</a></p>` : ''}
      ${canEdit() ? `<form class="cpanel" id="aNew"><h2 class="h-s">Start an assessment</h2><div class="aed-grid">
        ${fSel('project', 'Project', projects.map(p => [p.id, p.name + (p.is_sample ? ' (sample)' : '')]), focus ? focus.id : '')}
        ${fIn('phase', 'Phase', '', 'text', 'required maxlength="80" placeholder="For example Phase 1"')}
        ${fSel('kind', 'Kind of home', [['apartment', 'Apartments'], ['villa', 'Villas'], ['plot', 'Plots']], KIND_OF[(focus || projects[0] || {}).home_type] || 'apartment')}
        <label class="consent wide"><input type="checkbox" name="qa"><span>QA test case: never shown on the public site, even when approved</span></label></div>
        <button class="btn" type="submit">Create with the twelve checks</button><p class="done" role="status" hidden></p></form>` : ''}
      <div class="ctable-wrap"><table class="ct aed-list"><thead><tr><th>Project</th><th>Phase</th><th>Public</th><th>Working version</th><th></th></tr></thead><tbody>
      ${rows.map(a => { const vv = ver(a), pub = vv.find(v => v.state === 'approved'), work = vv.find(v => ['draft', 'submitted', 'returned'].includes(v.state));
        return `<tr><td><b>${esc(name(a.project_id))}</b>${a.is_qa ? ' <span class="label">QA</span>' : ''}</td><td>${esc(a.phase)}</td>
          <td>${pub ? `Version ${pub.version_no}<br><span class="mute">${esc(AS.day(pub.approved_at))}</span>` : '<span class="mute">Assessment pending</span>'}</td>
          <td>${work ? `<span class="aed-state ${work.state}">${esc(STATE[work.state])}</span><br><span class="mute">Version ${work.version_no}</span>` : '<span class="mute">None</span>'}</td>
          <td class="acts">${work ? `<a class="lk" href="#/console/assess/v-${work.id}">Open</a>` : ''}${pub ? `<a class="lk" href="#/console/assess/v-${pub.id}">View approved</a>` : ''}${pub && !work && canEdit() ? `<button class="lk" data-rev="${a.id}">Start a revision</button>` : ''}</td></tr>`; }).join('')
        || `<tr><td colspan="5" class="mute">${focus ? 'No assessment for this project yet.' : 'No assessments yet.'}</td></tr>`}
      </tbody></table></div><p class="done" id="aMsg" role="status" hidden></p>`;
    const f = $('#aNew', box);
    if (f) {
      f.elements.project.addEventListener('change', () => { const p = projects.find(x => x.id === f.elements.project.value); if (p) f.elements.kind.value = KIND_OF[p.home_type] || 'apartment'; });
      f.addEventListener('submit', async e => {
        e.preventDefault();
        const m = $('.done', f); m.hidden = false;
        if (!val(f, 'phase')) { m.textContent = 'Name the phase.'; return; }
        m.textContent = 'Creating…';
        const { data, error } = await sb.rpc('create_assessment', { project: val(f, 'project'), phase_label: val(f, 'phase'), kind: val(f, 'kind'), qa: !!val(f, 'qa') });
        if (error) { m.textContent = words(error); return; }
        go('#/console/assess/v-' + data);
      });
    }
    $$('[data-rev]', box).forEach(b => b.addEventListener('click', async () => {
      const { data, error } = await sb.rpc('start_assessment_revision', { assessment: b.dataset.rev });
      if (error) { const m = $('#aMsg', box); m.hidden = false; m.textContent = words(error); return; }
      go('#/console/assess/v-' + data);
    }));
  }

  /* ---------- One version: edit, check, submit, approve ---------- */
  async function editor(box, vid, flash) {
    const { sb, has } = A();
    const vr = await sb.from('assessment_versions').select('*').eq('id', vid).maybeSingle();
    if (vr.error || !vr.data) { box.innerHTML = `<p>${esc(vr.error ? words(vr.error) : 'That assessment version was not found.')}</p><p><a class="lk" href="#/console/assess">All assessments</a></p>`; return; }
    const v = vr.data;
    const [ar, fr, cr, rr] = await Promise.all([
      sb.from('assessments').select('*').eq('id', v.assessment_id).maybeSingle(),
      sb.from('assessment_findings').select('*').eq('version_id', vid).order('check_no').order('position'),
      sb.from('assessment_costs').select('*').eq('version_id', vid).order('position'),
      sb.from('assessment_recommendations').select('*').eq('version_id', vid).order('position'),
    ]);
    const a = ar.data, F = fr.data || [], CO = cr.data || [], R = rr.data || [];
    const ir = F.length ? await sb.from('assessment_finding_internal').select('*').in('finding_id', F.map(x => x.id)) : { data: [] };
    const I = Object.fromEntries((ir.data || []).map(x => [x.finding_id, x]));
    const pr = await sb.from('projects').select('id, name, sales_stage').eq('id', a.project_id).maybeSingle();
    const proj = pr.data || { name: a.project_id };
    const staff = await (async () => {
      const r = await sb.from('user_roles').select('user_id, role').in('role', ['advisor', 'listings_editor', 'approver', 'admin']);
      const ids = [...new Set((r.data || []).map(x => x.user_id))];
      if (!ids.length) return [[A().uid(), 'Me']];
      const p = await sb.from('profiles').select('id, full_name').in('id', ids);
      return ids.map(id => [id, ((p.data || []).find(x => x.id === id) || {}).full_name || 'Team member ' + id.slice(0, 6)]);
    })();
    const edit = ['draft', 'returned'].includes(v.state) && canEdit();
    const appr = v.state === 'submitted' && has('approver');

    const rowForm = f => {
      const c = CHECKS[f.check_no - 1], i = I[f.id] || {}, fx = f.facts || {}, narrow = f.scope_kind !== 'phase';
      return `<div class="aed-row" data-fid="${f.id}">
        <h4><span>${narrow ? esc(AS.SCOPE[f.scope_kind] + ': ' + f.scope_ref) : 'Whole phase'}</span>${narrow && edit ? `<button type="button" class="lk danger" data-delf="${f.id}">Remove this ${esc(AS.SCOPE[f.scope_kind].toLowerCase())} finding</button>` : ''}</h4>
        <div class="aed-grid">
          ${fSel('evidence_status', 'Evidence status', EV_OPTS, f.evidence_status, dis(edit))}
          ${fSel('finding', 'Finding', FD_OPTS, f.finding || '', dis(edit))}
          ${fIn('checked_on', 'Date checked', f.checked_on, 'date', dis(edit))}
          ${fTa('na_reason', 'If not applicable, why', f.na_reason, `maxlength="400" ${dis(edit)}`)}
          ${fIn('buyer_implication', 'What it means for a buyer, in one sentence', f.buyer_implication, 'text', `maxlength="300" class="wide" ${dis(edit)}`).replace('class="inp"', 'class="inp wide"')}
          ${fTa('public_evidence', 'Evidence, in the wording buyers see', f.public_evidence, `maxlength="600" ${dis(edit)}`)}
          ${(FACTS[c.n] || []).map(([k, t, ty]) => ty === 'ta' ? fTa('fact.' + k, t, fx[k], dis(edit)) : fIn('fact.' + k, t, fx[k], 'text', dis(edit))).join('')}
          ${fTa('open_action', 'Open action', f.open_action, `maxlength="400" ${dis(edit)}`)}
          ${fIn('action_owner', 'Who owns the action (shown publicly)', f.action_owner, 'text', `maxlength="80" ${dis(edit)}`)}
        </div>
        <div class="aed-int"><p>Team only: never shown on the website</p><div class="aed-grid">
          ${fTa('i.internal_ref', 'Internal reference (file, link or note)', i.internal_ref, dis(edit))}
          ${fTa('i.internal_notes', 'Internal notes', i.internal_notes, dis(edit))}
          ${fIn('i.reviewer_name', 'Reviewer', i.reviewer_name, 'text', dis(edit))}
          ${fIn('i.reviewer_role', 'Reviewer’s role', i.reviewer_role, 'text', dis(edit))}
          ${fIn('i.reviewed_on', 'Reviewed on', i.reviewed_on, 'date', dis(edit))}
          ${SPECIALIST.includes(c.n) ? `${fIn('i.specialist_name', 'Specialist (lawyer or engineer)', i.specialist_name, 'text', dis(edit))}
          ${fIn('i.specialist_role', 'Specialist’s qualification', i.specialist_role, 'text', dis(edit))}
          ${fIn('i.opinion_ref', 'Opinion reference', i.opinion_ref, 'text', dis(edit))}
          ${fIn('i.opinion_on', 'Opinion date', i.opinion_on, 'date', dis(edit))}
          ${fTa('i.opinion_scope', 'What the review covered', i.opinion_scope, dis(edit))}
          ${fTa('i.unresolved_questions', 'Unresolved questions', i.unresolved_questions, dis(edit))}` : ''}
          ${fSel('i.action_assignee', 'Action assigned to', [['', 'Nobody yet'], ...staff], i.action_assignee || '', dis(edit))}
          ${fIn('i.action_due', 'Action due', i.action_due, 'date', dis(edit))}
        </div></div></div>`;
    };
    const costForm = () => `<div class="aed-costs"><h4>Cost lines from the dated quote</h4>
      <p class="mute">Leave the amount empty when the quote lists a charge without a figure. It shows as Not priced and stays out of the total.</p>
      <table><thead><tr><th>Item</th><th>Kind</th><th>Amount (₹)</th><th>Refundable</th><th>Payable</th><th>Quote date</th><th>Applies to</th><th></th></tr></thead><tbody>
      ${CO.map(x => `<tr data-cid="${x.id}"><td><input name="label" value="${esc(x.label)}" ${dis(edit)}></td><td><select name="kind" ${dis(edit)}>${Object.entries(COST_KIND).map(([k, t]) => opt(k, t, x.kind)).join('')}</select></td>
        <td><input name="amount_inr" inputmode="numeric" value="${x.amount_inr ?? ''}" placeholder="Not priced" ${dis(edit)}></td><td><input type="checkbox" name="refundable" ${x.refundable ? 'checked' : ''} ${dis(edit)}></td>
        <td><input name="payable_at" value="${esc(x.payable_at || '')}" ${dis(edit)}></td><td><input type="date" name="quoted_on" value="${esc(x.quoted_on || '')}" ${dis(edit)}></td>
        <td><input name="scope_ref" value="${esc(x.scope_kind === 'phase' ? '' : x.scope_ref || '')}" placeholder="Whole phase" ${dis(edit)}></td><td>${edit ? `<button type="button" class="lk danger" data-delc="${x.id}">Remove</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="8" class="mute">No cost lines yet.</td></tr>'}
      </tbody></table>${edit ? '<button type="button" class="btn ghost" data-addc>Add a cost line</button>' : ''}</div>`;
    const recForm = x => `<div class="aed-row" data-rid="${x.id}"><h4><span>${esc(RC[x.kind])}</span>${edit ? `<button type="button" class="lk danger" data-delr="${x.id}">Remove</button>` : ''}</h4><div class="aed-grid">
      ${fSel('kind', 'Recommendation', Object.entries(RC).filter(([k]) => k !== 'remove_from_shortlist'), x.kind, dis(edit))}
      ${fSel('scope_kind', 'Applies to', SCOPE_OPTS, x.scope_kind, dis(edit))}
      ${fIn('scope_ref', 'Tower, building, plot or unit name', x.scope_ref, 'text', dis(edit))}
      ${fTa('action', 'Action', x.action, `maxlength="300" ${dis(edit)}`)}
      ${fTa('reason', 'Reason', x.reason, `maxlength="500" ${dis(edit)}`)}
      ${fTa('conditions', 'Conditions, what to negotiate, or what lifts the hold', x.conditions, `maxlength="600" ${dis(edit)}`)}
      ${fTa('evidence', 'Evidence (needed to negotiate)', x.evidence, `maxlength="600" ${dis(edit)}`)}
      ${fTa('changes_if', 'What would change this recommendation', x.changes_if, `maxlength="400" ${dis(edit)}`)}
    </div></div>`;

    box.innerHTML = `<div class="aed">
      <p><a class="lk" href="#/console/assess/${esc(a.project_id)}">${esc(proj.name)}: all phases</a></p>
      <div class="aed-head"><h2 class="h-m">${esc(proj.name)} · ${esc(a.phase)} <span class="mute">version ${v.version_no}</span></h2>
        <span class="aed-state ${v.state}">${esc(STATE[v.state])}</span></div>
      ${a.is_qa ? '<p class="qa-flag">QA test case, never public</p>' : ''}
      ${v.review_note && v.state === 'returned' ? `<p class="aed-note"><b>Approver’s note:</b> ${esc(v.review_note)}</p>` : ''}
      ${v.state === 'approved' ? `<p class="aed-ok">Public since ${esc(AS.day(v.approved_at))}. To change it, start a revision from the list; this version stays public until the revision is approved.</p>` : ''}
      ${flash ? `<p class="aed-ok" role="status">${esc(flash)}</p>` : ''}
      <form id="aedForm" novalidate>
        <div class="cpanel">${fTa('summary', 'One line for buyers: what this review covered', v.summary, `maxlength="400" ${dis(edit)}`)}</div>
        ${AREAS.map(([k, t]) => `<p class="eyebrow dk">${esc(t)}</p>${CHECKS.filter(c => c.a === k).map(c => {
          const rows = F.filter(f => f.check_no === c.n), ph = rows.find(f => f.scope_kind === 'phase') || {}, n = rows.length - 1;
          return `<details class="aed-check" data-check="${c.n}"><summary><span class="an">${String(c.n).padStart(2, '0')}</span><span><b>${esc(c.t)}</b>${n > 0 ? ` <span class="mute">+ ${n} narrower</span>` : ''}</span><span class="atags">${AS.chipFd(ph.finding)}${AS.chipEv(ph.evidence_status)}</span></summary>
            <div class="aed-body"><p class="mute">${esc(AS.what(c, a.property_kind))}</p>
              ${rows.map(rowForm).join('')}
              ${edit ? `<div class="aed-grid aed-add">${fSel('add_kind_' + c.n, 'Add a narrower finding for', SCOPE_OPTS.filter(([k]) => k !== 'phase'), a.property_kind === 'plot' ? 'plot' : 'tower')}${fIn('add_ref_' + c.n, 'Name', '', 'text', 'maxlength="60" placeholder="For example Tower B"')}<button type="button" class="btn ghost" data-addf="${c.n}">Add</button></div>` : ''}
              ${c.n === 7 ? costForm() : ''}
            </div></details>`; }).join('')}`).join('')}
        <h3 class="h-s">Recommendations</h3>
        <p class="mute">Each needs an action, a reason and what would change it. Two can stand together, such as Shortlist for a visit and Hold before paying.</p>
        ${R.map(recForm).join('') || '<p class="mute">No recommendations yet.</p>'}
        ${edit ? '<button type="button" class="btn ghost" data-addr>Add a recommendation</button>' : ''}
      </form>
      <div id="aedProbs"></div>
      <details class="cpanel" id="aedPrev"><summary><b>Preview as buyers will see it</b></summary><div class="xp-assess" id="aedPrevBody"></div></details>
      <div class="aed-bar">
        ${edit ? '<button class="btn" data-save>Save draft</button><button class="btn ghost" data-check>Check what is missing</button><button class="btn ghost" data-submit>Submit for approval</button>' : ''}
        ${appr ? `<label class="inp"><span>Note for the editor (needed to return)</span><input id="aedNote" maxlength="1500"></label><button class="btn" data-approve>Approve and publish</button><button class="btn ghost" data-return>Return for changes</button>` : ''}
        ${v.state === 'submitted' && !has('approver') ? '<p class="msg">Waiting for an approver.</p>' : ''}
        <p class="msg" id="aedMsg" role="status"></p></div></div>`;
    const form = $('#aedForm', box), msg = $('#aedMsg', box);
    const say = t => { msg.textContent = t; };

    // Collect every change and write it. Returns false and says why if anything was refused.
    async function save() {
      if (!edit) return true;
      say('Saving…');
      const jobs = [];
      const sum = val(form, 'summary');
      if (sum !== (v.summary || null)) jobs.push(sb.from('assessment_versions').update({ summary: sum }).eq('id', vid));
      for (const el of $$('[data-fid]', form)) {
        const f = F.find(x => x.id === el.dataset.fid), c = f.check_no;
        const facts = Object.fromEntries((FACTS[c] || []).map(([k]) => [k, val(el, 'fact.' + k)]).filter(([, x]) => x != null));
        const patch = { evidence_status: val(el, 'evidence_status'), finding: val(el, 'finding'), checked_on: val(el, 'checked_on'), na_reason: val(el, 'na_reason'),
          buyer_implication: val(el, 'buyer_implication'), public_evidence: val(el, 'public_evidence'), open_action: val(el, 'open_action'), action_owner: val(el, 'action_owner'), facts };
        if (Object.keys(patch).some(k => JSON.stringify(patch[k] ?? null) !== JSON.stringify(k === 'facts' ? (f.facts || {}) : (f[k] ?? null))))
          jobs.push(sb.from('assessment_findings').update(patch).eq('id', f.id));
        const i = I[f.id] || {}, ik = ['internal_ref', 'internal_notes', 'reviewer_name', 'reviewer_role', 'reviewed_on', 'specialist_name', 'specialist_role', 'opinion_ref', 'opinion_on', 'opinion_scope', 'unresolved_questions', 'action_assignee', 'action_due'];
        const ip = Object.fromEntries(ik.map(k => [k, val(el, 'i.' + k)]).filter(([, x]) => x !== undefined));
        if (Object.keys(ip).some(k => (ip[k] ?? null) !== (i[k] ?? null))) jobs.push(sb.from('assessment_finding_internal').upsert({ finding_id: f.id, ...ip }));
      }
      for (const tr of $$('[data-cid]', form)) {
        const x = CO.find(c => c.id === tr.dataset.cid), amt = val(tr, 'amount_inr'), ref = val(tr, 'scope_ref');
        if (amt != null && !/^\d+$/.test(amt.replace(/[,\s]/g, ''))) { say('Amounts are whole rupees, or empty when the quote gives no figure.'); return false; }
        const patch = { label: val(tr, 'label') || 'Unnamed charge', kind: val(tr, 'kind'), amount_inr: amt == null ? null : Number(amt.replace(/[,\s]/g, '')), refundable: val(tr, 'refundable'),
          payable_at: val(tr, 'payable_at'), quoted_on: val(tr, 'quoted_on'), scope_kind: ref ? (a.property_kind === 'plot' ? 'plot' : 'tower') : 'phase', scope_ref: ref };
        if (Object.keys(patch).some(k => (patch[k] ?? null) !== (x[k] ?? null))) jobs.push(sb.from('assessment_costs').update(patch).eq('id', x.id));
      }
      for (const el of $$('[data-rid]', form)) {
        const x = R.find(r => r.id === el.dataset.rid), sk = val(el, 'scope_kind');
        const patch = { kind: val(el, 'kind'), scope_kind: sk, scope_ref: sk === 'phase' ? null : val(el, 'scope_ref'), action: val(el, 'action') || '…', reason: val(el, 'reason') || '…',
          conditions: val(el, 'conditions'), evidence: val(el, 'evidence'), changes_if: val(el, 'changes_if') };
        if (Object.keys(patch).some(k => (patch[k] ?? null) !== (x[k] ?? null))) jobs.push(sb.from('assessment_recommendations').update(patch).eq('id', x.id));
      }
      const res = await Promise.all(jobs), bad = res.find(r => r && r.error);
      if (bad) { say(words(bad.error)); return false; }
      say(jobs.length ? 'Saved.' : 'No changes to save.');
      return true;
    }
    const reload = t => editor(box, vid, t);
    const after = async (fn, done) => { if (!(await save())) return; const r = await fn(); if (r && r.error) { say(words(r.error)); return; } reload(done); };
    const problems = async () => {
      const { data, error } = await sb.rpc('assessment_problems', { v: vid });
      if (error) { say(words(error)); return null; }
      $('#aedProbs', box).innerHTML = problemsBox(data || []);
      return data || [];
    };

    box.addEventListener('click', async e => {
      const t = e.target;
      if (t.closest('[data-save]')) { if (await save()) reload('Draft saved. Nothing changes on the website until an approver publishes it.'); }
      else if (t.closest('[data-check]')) { if (await save()) problems(); }
      else if (t.closest('[data-submit]')) {
        if (!(await save())) return;
        const p = await problems(); if (!p || p.length) { say('Finish the items listed before submitting.'); return; }
        const { error } = await sb.rpc('submit_assessment', { v: vid }); if (error) { say(words(error)); return; }
        reload('Submitted. An approver will review it.');
      } else if (t.closest('[data-approve]')) {
        const p = await problems(); if (!p || p.length) { say('This version is missing items. Return it with a note.'); return; }
        const { error } = await sb.rpc('approve_assessment', { v: vid, note: ($('#aedNote', box).value || '').trim() || null }); if (error) { say(words(error)); return; }
        AS.clear(); reload('Approved. It is now public, and any earlier version is replaced.');
      } else if (t.closest('[data-return]')) {
        const note = ($('#aedNote', box).value || '').trim(); if (!note) { say('Write a note saying what needs changing.'); return; }
        const { error } = await sb.rpc('return_assessment', { v: vid, note }); if (error) { say(words(error)); return; }
        reload('Returned to the editor with your note.');
      } else if (t.closest('[data-addf]')) {
        const n = +t.closest('[data-addf]').dataset.addf, ref = val(form, 'add_ref_' + n);
        if (!ref) { say('Name the tower, building, plot or unit first.'); return; }
        after(() => sb.from('assessment_findings').insert({ version_id: vid, check_no: n, scope_kind: val(form, 'add_kind_' + n), scope_ref: ref, position: F.length }), 'Added. Fill it in below the whole-phase finding.');
      } else if (t.closest('[data-delf]')) after(() => sb.from('assessment_findings').delete().eq('id', t.closest('[data-delf]').dataset.delf), 'Removed.');
      else if (t.closest('[data-addc]')) after(() => sb.from('assessment_costs').insert({ version_id: vid, label: 'New charge', kind: 'mandatory_charge', position: CO.length }), 'Cost line added.');
      else if (t.closest('[data-delc]')) after(() => sb.from('assessment_costs').delete().eq('id', t.closest('[data-delc]').dataset.delc), 'Removed.');
      else if (t.closest('[data-addr]')) after(() => sb.from('assessment_recommendations').insert({ version_id: vid, kind: 'shortlist_visit', action: 'Describe the action.', reason: 'Give the reason.', position: R.length }), 'Recommendation added.');
      else if (t.closest('[data-delr]')) after(() => sb.from('assessment_recommendations').delete().eq('id', t.closest('[data-delr]').dataset.delr), 'Removed.');
    });
    $('#aedPrev', box).addEventListener('toggle', ev => {
      if (!ev.target.open) return;
      const shaped = { id: a.id, project: a.project_id, phase: a.phase, kind: a.property_kind, qa: a.is_qa, approved: v.approved_at || new Date().toISOString(), summary: val(form, 'summary') || v.summary || '', findings: F, costs: CO, recs: R };
      $('#aedPrevBody', box).innerHTML = `<p class="mute">As last saved.${v.state === 'approved' ? '' : ' Not public until approved.'}</p>` + AS.full(shaped, { kind: 'phase', ref: '' });
    });
    if (v.state === 'submitted') problems();
  }

  /* ================= Second opinions ================= */
  const BCHECK = [
    ['budget', 'Budget and cash flow', 'Known cash required against the buyer’s budget, payment ability and the plan’s due dates. Unpriced charges stay unknown.'],
    ['commute', 'Commute', 'From this home to the actual workplace or school, at the usual time. Say whether it was observed or estimated.'],
    ['space', 'Usable space', 'Whether the layout fits the household: rooms, storage, furniture, work-from-home needs.'],
    ['unit', 'The specific unit', 'Light, noise, privacy, facing, floor, distance to the lift, and the outlook from this unit.'],
    ['timing', 'Timing and non-negotiables', 'Possession against when the buyer needs to move, and anything they said they will not accept.'],
  ];
  const BASIS = { observed: 'Observed', estimated: 'Estimated', stated_by_buyer: 'You told us', document: 'From a document', awaiting: 'Awaiting' };
  const INPUTS = [['budget', 'Budget ceiling, all in'], ['cash', 'Cash available before possession'], ['monthly', 'Monthly payment they are comfortable with'],
    ['commute', 'Places to reach and the usual time (one per line)', 'ta'], ['household', 'Household and space needs', 'ta'], ['musts', 'Non-negotiables', 'ta'], ['move_by', 'Needs to move by']];
  const isSO = r => r.item !== 'eoi' && (r.kind === 'second_opinion' || (r.payload || {}).intent === 'second_opinion');

  async function opinionTab(box, arg) {
    const { sb } = A();
    if (arg) return opinionEditor(box, arg);
    const [inb, op] = await Promise.all([
      sb.from('advisor_inbox').select('*').order('created_at', { ascending: false }).limit(300),
      sb.from('second_opinions').select('id, brief_id, state, shared_at, updated_at'),
    ]);
    const reqs = (inb.data || []).filter(isSO), ops = op.data || [];
    // Approvers also see opinions waiting for them that are not in their own inbox
    const extra = ops.filter(o => !reqs.some(r => r.id === o.brief_id));
    box.innerHTML = `<p class="mute">Second-opinion requests from the website and from signed-in buyers. An advisor prepares each one; an approver shares it with the buyer’s account. Nothing here is ever public.</p>
      <div class="ctable-wrap"><table class="ct"><thead><tr><th>Ref</th><th>Client</th><th>Home</th><th>Second opinion</th><th></th></tr></thead><tbody>
      ${reqs.map(r => { const o = ops.find(x => x.brief_id === r.id && x.state !== 'withdrawn');
        return `<tr><td>${esc(r.ref)}</td><td>${esc(r.full_name || '')}</td><td>${esc(r.project_name || '')}</td><td>${o ? `<span class="aed-state ${o.state === 'shared' ? 'approved' : o.state}">${esc(OSTATE[o.state])}</span>` : '<span class="mute">Not started</span>'}</td><td><a class="lk" href="#/console/opinions/${esc(r.id)}">Open</a></td></tr>`; }).join('')}
      ${extra.map(o => `<tr><td colspan="3" class="mute">Request assigned to another advisor</td><td><span class="aed-state ${o.state === 'shared' ? 'approved' : o.state}">${esc(OSTATE[o.state])}</span></td><td><a class="lk" href="#/console/opinions/${esc(o.brief_id)}">Open</a></td></tr>`).join('')}
      ${reqs.length + extra.length ? '' : '<tr><td colspan="5" class="mute">No second-opinion requests yet.</td></tr>'}</tbody></table></div>`;
  }

  async function opinionEditor(box, briefId, flash) {
    const { sb, has } = A();
    const [br, op] = await Promise.all([
      sb.from('advisor_inbox').select('*').eq('id', briefId).maybeSingle(),
      sb.from('second_opinions').select('*').eq('brief_id', briefId).neq('state', 'withdrawn').maybeSingle(),
    ]);
    const r = br.data, o = op.data;
    const back = '<p><a class="lk" href="#/console/opinions">All second opinions</a></p>';
    if (!o) {
      if (!r) { box.innerHTML = back + '<p>That request was not found, or it is assigned to someone else.</p>'; return; }
      box.innerHTML = back + `<div class="cpanel"><h2 class="h-m">${esc(r.ref)} · ${esc(r.full_name || 'Buyer')}</h2>
        <p>No second opinion has been started for this request.</p>
        ${r.assigned_advisor || has('admin') ? '<button class="btn" data-start>Start the second opinion</button>' : '<p class="mute">Assign the request to an advisor first, from Enquiries.</p>'}<p class="done" role="status" hidden></p></div>`;
      const b = $('[data-start]', box);
      b && b.addEventListener('click', async () => {
        const { error } = await sb.rpc('create_second_opinion', { brief: briefId });
        if (error) { const m = $('.done', box); m.hidden = false; m.textContent = words(error); return; }
        opinionEditor(box, briefId);
      });
      return;
    }
    const [hr, pj, asx] = await Promise.all([
      sb.from('second_opinion_homes').select('*').eq('opinion_id', o.id).order('position'),
      sb.from('projects').select('id, name, home_type').order('name'),
      sb.from('assessments').select('id, project_id, phase'),
    ]);
    const H = hr.data || [], hid = H.map(h => h.id);
    const [cr, rr, vr] = await Promise.all([
      hid.length ? sb.from('second_opinion_checks').select('*').in('home_id', hid) : { data: [] },
      hid.length ? sb.from('second_opinion_recs').select('*').in('home_id', hid).order('position') : { data: [] },
      H.some(h => h.assessment_version_id) ? sb.from('assessment_versions').select('id, version_no, approved_at, state').in('id', H.map(h => h.assessment_version_id).filter(Boolean)) : { data: [] },
    ]);
    const CK = cr.data || [], RR = rr.data || [], VV = vr.data || [], PJ = pj.data || [], AX = asx.data || [];
    const pname = id => (PJ.find(p => p.id === id) || { name: id }).name;
    const edit = ['draft', 'returned'].includes(o.state) && (has('advisor') || has('admin'));
    const appr = o.state === 'submitted' && has('approver');
    const inp = o.inputs || {};
    const recForm = x => `<div class="aed-row" data-srid="${x.id}"><h4><span>${esc(RC[x.kind])}</span>${edit ? `<button type="button" class="lk danger" data-delsr="${x.id}">Remove</button>` : ''}</h4><div class="aed-grid">
      ${fSel('kind', 'Recommendation', Object.entries(RC), x.kind, dis(edit))}
      ${fTa('action', 'Action', x.action, dis(edit))}${fTa('reason', 'Reason', x.reason, dis(edit))}
      ${fTa('conditions', 'Conditions, what to negotiate, or what lifts the hold', x.conditions, dis(edit))}${fTa('evidence', 'Evidence', x.evidence, dis(edit))}
      ${fTa('changes_if', 'What would change this', x.changes_if, dis(edit))}</div></div>`;
    const homeCard = h => {
      const vv = VV.find(x => x.id === h.assessment_version_id);
      return `<div class="cpanel" data-hid="${h.id}">
        <div class="aed-head"><h3 class="h-s">${h.position}. ${esc(pname(h.project_id))}${h.unit_ref ? ' · Unit ' + esc(h.unit_ref) : ''}${h.scope_kind !== 'phase' ? ' · ' + esc(h.scope_ref) : ''}</h3>${edit ? `<button type="button" class="lk danger" data-delh="${h.id}">Remove this home</button>` : ''}</div>
        <p>${vv ? `<span class="so-pub">Published project findings</span> attached: version ${vv.version_no}, approved ${esc(AS.day(vv.approved_at))}.` : '<span class="pendb">Assessment pending</span> No approved project assessment is attached. The buyer sees that it is pending.'}
          ${edit ? ' <button type="button" class="lk" data-refresh="' + h.id + '">Attach the latest approved version</button>' : ''}</p>
        <div class="aed-grid">${fIn('unit_ref', 'Unit', h.unit_ref, 'text', dis(edit))}${fTa('decisive_tradeoff', 'The trade-off that decides it', h.decisive_tradeoff, dis(edit))}${fTa('next_verification', 'Next thing to verify', h.next_verification, dis(edit))}</div>
        ${BCHECK.map(([k, t, d]) => { const c = CK.find(x => x.home_id === h.id && x.check_key === k) || {};
          return `<div class="aed-row" data-ckid="${c.id || ''}"><h4><span>${esc(t)}</span></h4><p class="mute">${esc(d)}</p><div class="aed-grid">
            ${fSel('basis', 'How we know', Object.entries(BASIS), c.basis || 'awaiting', dis(edit))}${fSel('finding', 'Finding', FD_OPTS, c.finding || '', dis(edit))}
            ${fTa('output', 'Result', c.output, dis(edit))}${fIn('implication', 'What it means for this buyer', c.implication, 'text', dis(edit))}${fTa('next_action', 'Next action', c.next_action, dis(edit))}</div></div>`; }).join('')}
        <h4>Recommendations for this buyer</h4>${RR.filter(x => x.home_id === h.id).map(recForm).join('') || '<p class="mute">None yet.</p>'}
        ${edit ? `<button type="button" class="btn ghost" data-addsr="${h.id}">Add a recommendation</button>` : ''}</div>`;
    };
    box.innerHTML = back + `<div class="aed">
      <div class="aed-head"><h2 class="h-m">Second opinion · ${esc(r ? r.ref : '')} ${esc(r && r.full_name ? '· ' + r.full_name : '')}</h2><span class="aed-state ${o.state === 'shared' ? 'approved' : o.state}">${esc(OSTATE[o.state])}</span></div>
      <p class="mute">Private to this buyer, their advisor and approvers. Project findings come from the published assessment; everything else here is for this buyer only.</p>
      ${o.review_note && o.state === 'returned' ? `<p class="aed-note"><b>Approver’s note:</b> ${esc(o.review_note)}</p>` : ''}
      ${flash ? `<p class="aed-ok" role="status">${esc(flash)}</p>` : ''}
      <form id="soForm" novalidate>
        <div class="cpanel"><h3 class="h-s">What the buyer told us</h3><div class="aed-grid">${INPUTS.map(([k, t, ty]) => ty === 'ta' ? fTa('in.' + k, t, inp[k], dis(edit)) : fIn('in.' + k, t, inp[k], 'text', dis(edit))).join('')}</div></div>
        <div class="cpanel"><div class="aed-grid">${fTa('summary', 'Summary for the buyer', o.summary, `maxlength="600" ${dis(edit)}`)}${fTa('decisive_tradeoffs', 'The trade-offs that decide it, across the homes', o.decisive_tradeoffs, `maxlength="1500" ${dis(edit)}`)}</div></div>
        ${H.map(homeCard).join('')}
        ${edit && H.length < 3 ? `<div class="cpanel"><h3 class="h-s">Add a home (up to three)</h3><div class="aed-grid">
          ${fSel('add_project', 'Project', PJ.map(p => [p.id, p.name]), (r && r.project_id) || '')}
          ${fSel('add_assess', 'Phase assessment', [['', 'The only phase, if there is one'], ...AX.map(x => [x.id, pname(x.project_id) + ': ' + x.phase])], '')}
          ${fIn('add_unit', 'Unit', '', 'text', 'maxlength="60"')}${fSel('add_scope', 'Tower, building or plot', SCOPE_OPTS, 'phase')}${fIn('add_scope_ref', 'Its name', '', 'text', 'maxlength="60"')}</div>
          <button type="button" class="btn ghost" data-addh>Add this home</button></div>` : ''}
      </form>
      <div id="soProbs"></div>
      <div class="aed-bar">
        ${edit ? '<button class="btn" data-sosave>Save draft</button><button class="btn ghost" data-socheck>Check what is missing</button><button class="btn ghost" data-sosubmit>Submit for approval</button>' : ''}
        ${appr ? '<label class="inp"><span>Note (needed to return)</span><input id="soNote" maxlength="1500"></label><button class="btn" data-soshare>Share with the buyer</button><button class="btn ghost" data-soreturn>Return for changes</button>' : ''}
        ${o.state === 'shared' ? `<p class="msg">Shared ${esc(AS.day(o.shared_at))}. The buyer sees it in their account.</p>` : ''}
        ${o.state !== 'withdrawn' && (has('advisor') || has('admin')) && o.state !== 'shared' ? '<button class="lk danger" data-sowd>Withdraw</button>' : ''}
        <p class="msg" id="soMsg" role="status"></p></div></div>`;
    const form = $('#soForm', box), msg = $('#soMsg', box), say = t => { msg.textContent = t; };
    async function save() {
      if (!edit) return true;
      say('Saving…');
      const jobs = [], inputs = Object.fromEntries(INPUTS.map(([k]) => [k, val(form, 'in.' + k)]).filter(([, x]) => x != null));
      const top = { inputs, summary: val(form, 'summary'), decisive_tradeoffs: val(form, 'decisive_tradeoffs') };
      if (JSON.stringify(top.inputs) !== JSON.stringify(o.inputs || {}) || top.summary !== (o.summary ?? null) || top.decisive_tradeoffs !== (o.decisive_tradeoffs ?? null)) jobs.push(sb.from('second_opinions').update(top).eq('id', o.id));
      for (const el of $$('[data-hid]', form)) {
        const h = H.find(x => x.id === el.dataset.hid), p = { unit_ref: val(el, 'unit_ref'), decisive_tradeoff: val(el, 'decisive_tradeoff'), next_verification: val(el, 'next_verification') };
        if (Object.keys(p).some(k => p[k] !== (h[k] ?? null))) jobs.push(sb.from('second_opinion_homes').update(p).eq('id', h.id));
      }
      for (const el of $$('[data-ckid]', form)) {
        const c = CK.find(x => x.id === el.dataset.ckid); if (!c) continue;
        const p = { basis: val(el, 'basis'), finding: val(el, 'finding'), output: val(el, 'output'), implication: val(el, 'implication'), next_action: val(el, 'next_action') };
        if (Object.keys(p).some(k => p[k] !== (c[k] ?? null))) jobs.push(sb.from('second_opinion_checks').update(p).eq('id', c.id));
      }
      for (const el of $$('[data-srid]', form)) {
        const x = RR.find(y => y.id === el.dataset.srid), p = { kind: val(el, 'kind'), action: val(el, 'action') || '…', reason: val(el, 'reason') || '…', conditions: val(el, 'conditions'), evidence: val(el, 'evidence'), changes_if: val(el, 'changes_if') };
        if (Object.keys(p).some(k => p[k] !== (x[k] ?? null))) jobs.push(sb.from('second_opinion_recs').update(p).eq('id', x.id));
      }
      const bad = (await Promise.all(jobs)).find(x => x && x.error);
      if (bad) { say(words(bad.error)); return false; }
      say(jobs.length ? 'Saved.' : 'No changes to save.');
      return true;
    }
    const reload = t => opinionEditor(box, briefId, t);
    const after = async (fn, done) => { if (!(await save())) return; const x = await fn(); if (x && x.error) { say(words(x.error)); return; } reload(done); };
    const problems = async () => {
      const { data, error } = await sb.rpc('second_opinion_problems', { o: o.id });
      if (error) { say(words(error)); return null; }
      $('#soProbs', box).innerHTML = problemsBox(data || []); return data || [];
    };
    box.onclick = async e => {
      const t = e.target;
      if (t.closest('[data-sosave]')) { if (await save()) reload('Draft saved. The buyer sees nothing until an approver shares it.'); }
      else if (t.closest('[data-socheck]')) { if (await save()) problems(); }
      else if (t.closest('[data-sosubmit]')) {
        if (!(await save())) return; const p = await problems(); if (!p || p.length) { say('Finish the items listed before submitting.'); return; }
        const { error } = await sb.rpc('submit_second_opinion', { o: o.id }); if (error) { say(words(error)); return; } reload('Submitted for approval.');
      } else if (t.closest('[data-soshare]')) {
        const { error } = await sb.rpc('share_second_opinion', { o: o.id, note: ($('#soNote', box).value || '').trim() || null }); if (error) { say(words(error)); return; }
        reload('Shared. The buyer sees it in their account, and their timeline says it is ready.');
      } else if (t.closest('[data-soreturn]')) {
        const note = ($('#soNote', box).value || '').trim(); if (!note) { say('Write a note saying what needs changing.'); return; }
        const { error } = await sb.rpc('return_second_opinion', { o: o.id, note }); if (error) { say(words(error)); return; } reload('Returned with your note.');
      } else if (t.closest('[data-sowd]')) {
        if (!confirm('Withdraw this second opinion? The buyer will not see it.')) return;
        const { error } = await sb.rpc('withdraw_second_opinion', { o: o.id }); if (error) { say(words(error)); return; } opinionTab(box);
      } else if (t.closest('[data-addh]')) {
        after(() => sb.rpc('add_opinion_home', { opinion: o.id, project: val(form, 'add_project'), assessment: val(form, 'add_assess'), unit: val(form, 'add_unit'), scope: val(form, 'add_scope'), scope_label: val(form, 'add_scope_ref') }), 'Home added with its five private checks.');
      } else if (t.closest('[data-delh]')) after(() => sb.from('second_opinion_homes').delete().eq('id', t.closest('[data-delh]').dataset.delh), 'Home removed.');
      else if (t.closest('[data-refresh]')) after(() => sb.rpc('refresh_opinion_home', { home: t.closest('[data-refresh]').dataset.refresh }), 'Attached the latest approved assessment.');
      else if (t.closest('[data-addsr]')) after(() => sb.from('second_opinion_recs').insert({ home_id: t.closest('[data-addsr]').dataset.addsr, kind: 'shortlist_visit', action: 'Describe the action.', reason: 'Give the reason.' }), 'Recommendation added.');
      else if (t.closest('[data-delsr]')) after(() => sb.from('second_opinion_recs').delete().eq('id', t.closest('[data-delsr]').dataset.delsr), 'Removed.');
    };
  }

  /* ================= The buyer's page ================= */
  async function loadOpinion(id) {
    const { sb } = A();
    const op = await sb.from('second_opinions').select('*').eq('id', id).maybeSingle();
    if (op.error || !op.data) return null;
    const o = op.data;
    const hr = await sb.from('second_opinion_homes').select('*').eq('opinion_id', id).order('position');
    const H = hr.data || [], ids = H.map(h => h.id), vids = H.map(h => h.assessment_version_id).filter(Boolean);
    const [cr, rr, vr, fr, cor, rcr, ar] = await Promise.all([
      ids.length ? sb.from('second_opinion_checks').select('*').in('home_id', ids) : { data: [] },
      ids.length ? sb.from('second_opinion_recs').select('*').in('home_id', ids).order('position') : { data: [] },
      vids.length ? sb.from('assessment_versions').select('*').in('id', vids) : { data: [] },
      vids.length ? sb.from('assessment_findings').select('*').in('version_id', vids) : { data: [] },
      vids.length ? sb.from('assessment_costs').select('*').in('version_id', vids) : { data: [] },
      vids.length ? sb.from('assessment_recommendations').select('*').in('version_id', vids) : { data: [] },
      sb.from('assessments').select('*').in('id', H.map(h => h.assessment_id).filter(Boolean)),
    ]);
    const assessmentOf = h => {
      const v = (vr.data || []).find(x => x.id === h.assessment_version_id); if (!v) return null;
      const a = (ar.data || []).find(x => x.id === v.assessment_id) || { id: v.assessment_id, project_id: h.project_id, phase: '', property_kind: 'apartment' };
      return AS.shape({ ...a, assessment_versions: [{ ...v, state: 'approved', assessment_findings: (fr.data || []).filter(f => f.version_id === v.id), assessment_costs: (cor.data || []).filter(f => f.version_id === v.id), assessment_recommendations: (rcr.data || []).filter(f => f.version_id === v.id) }] });
    };
    return { o, homes: H.map(h => ({ ...h, a: assessmentOf(h), checks: (cr.data || []).filter(c => c.home_id === h.id), recs: (rr.data || []).filter(c => c.home_id === h.id) })) };
  }
  async function buyerPage(v, id) {
    const a = A();
    if (!a || !a.isReady()) { v.innerHTML = '<section class="sec"><div class="wrap"><p class="mute" role="status">Loading…</p></div></section>'; return 'Your second opinion'; }
    if (!a.signedIn()) { location.hash = '#/account'; return 'Sign in'; }
    const d = id && await loadOpinion(id);
    if (!d) { v.innerHTML = a.hero('Your second opinion', 'Not <em>available.</em>', 'This second opinion was not found, or it has not been shared with you yet.') + '<section class="sec"><div class="wrap"><a class="lk" href="#/account">Back to your account</a></div></section>'; return 'Your second opinion'; }
    const { o, homes } = d, n = homes.length;
    const name = h => { const l = byId(h.project_id); return l ? l.name : h.project_id; };
    const sc = h => h.scope_kind === 'phase' ? { kind: 'phase', ref: '' } : { kind: h.scope_kind, ref: h.scope_ref };
    const pub = h => {
      if (!h.a) return '<span class="pendb">Assessment pending</span><p>Brickloop has not published a reviewed assessment for this project.</p>';
      const s = sc(h), res = CHECKS.map(c => ({ c, r: AS.resolve(h.a, c.n, s) })), open = res.filter(x => x.r.row.finding === 'requires_resolution' || x.r.gap), k = AS.costsFor(h.a, s);
      return `<p>${esc(h.a.phase)}${s.kind !== 'phase' ? ', ' + esc(s.ref) : ''} · reviewed ${esc(AS.day(h.a.approved))}</p>
        ${open.length ? `<p><b>Open:</b> ${open.map(x => esc(x.c.t) + (x.r.gap ? ` (not checked for ${esc(s.ref)})` : '')).join('; ')}</p>` : '<p>Nothing to resolve.</p>'}
        ${k.rows.length ? `<p><b>Known cash required:</b> ${esc(AS.inr(k.known))}${k.unpriced.length ? `, excluding ${k.unpriced.map(c => esc(c.label)).join(', ')} (not priced)` : ''}</p>` : ''}
        <a class="lk" href="#home/${esc(h.project_id)}">Full assessment</a>`;
    };
    const cell = (h, k) => { const c = h.checks.find(x => x.check_key === k) || {};
      return `<div class="atags">${AS.chipFd(c.finding)}<span class="chip ${c.basis === 'observed' ? 'obs' : c.basis === 'estimated' ? 'est' : c.basis === 'awaiting' ? 'pen' : 'own'}">${esc(BASIS[c.basis] || 'Awaiting')}</span></div>${c.output ? `<p>${esc(c.output)}</p>` : ''}${c.implication ? `<p><b>${esc(c.implication)}</b></p>` : ''}${c.next_action ? `<p class="mute">Next: ${esc(c.next_action)}</p>` : ''}`; };
    const grid = (k, f, cls = '') => `<div class="k ${cls}">${k}</div>${homes.map(h => `<div class="${cls}">${f(h)}</div>`).join('')}`;
    const inp = o.inputs || {}, told = INPUTS.filter(([k]) => inp[k]);
    v.innerHTML = a.hero('Your Decision Note', 'Side by side, <em>for you.</em>', `Shared ${esc(AS.day(o.shared_at))}. Private buyer review.`, 'tight') + `
    <section class="sec"><div class="wrap so">
      ${o.summary ? `<p class="alede">${esc(o.summary)}</p>` : ''}
      ${o.decisive_tradeoffs ? `<div class="aed-note"><b>What decides it</b><p>${esc(o.decisive_tradeoffs)}</p></div>` : ''}
      <div class="so-grid" style="--n:${n}">
        ${grid('', h => `<h3 class="h-s">${esc(name(h))}</h3>${h.unit_ref ? `<p>Unit ${esc(h.unit_ref)}</p>` : ''}`, 'h')}
        <div class="so-sec"><span class="so-pub">Published project findings</span> <span class="mute">The same for every buyer, from Brickloop’s approved assessment.</span></div>
        ${grid('Project assessment', pub)}
        <div class="so-sec"><span class="so-you">For you</span> <span class="mute">Based on what you told us. Not published anywhere.</span></div>
        ${BCHECK.map(([k, t]) => grid(esc(t), h => cell(h, k))).join('')}
        ${grid('Our recommendation', h => h.recs.length ? `<ul class="arecs">${h.recs.map(r => `<li class="rec-${r.kind}"><p class="rk">${esc(RC[r.kind])}</p><p class="ra">${esc(r.action)}</p><p class="rr">${esc(r.reason)}</p>${r.conditions ? `<p class="rc"><span>${r.kind === 'hold_before_paying' ? 'What lifts the hold' : 'Conditions'}</span>${esc(r.conditions)}</p>` : ''}${r.changes_if ? `<p class="rc"><span>What would change this</span>${esc(r.changes_if)}</p>` : ''}</li>`).join('')}</ul>` : '<p class="mute">None</p>')}
        ${grid('The trade-off that decides it', h => `<p>${esc(h.decisive_tradeoff || '')}</p>`)}
        ${grid('Verify next', h => `<p>${esc(h.next_verification || '')}</p>`)}
      </div>
      ${told.length ? `<details class="cpanel"><summary><b>What you told us</b></summary><dl class="kv">${told.map(([k, t]) => `<div><dt>${esc(t)}</dt><dd>${esc(inp[k])}</dd></div>`).join('')}</dl></details>` : ''}
      <button class="lk" data-print-note>Print Decision Note</button><p class="fine dk">The decision is yours. Ask your advisor about anything here. <a class="lk" href="#/how-we-assess">How we assess</a></p>
    </div></section>`;
    return 'Your second opinion';
  }
  async function accountList(el) {
    if (!el) return;
    const { sb, uid } = A();
    const op = await sb.from('second_opinions').select('id, brief_id, state, shared_at').eq('state', 'shared');
    const xs = op.data || [];
    if (!xs.length) { el.innerHTML = ''; return; }
    const br = await sb.from('briefs').select('id, ref, user_id').in('id', xs.map(x => x.brief_id));
    const mine = xs.filter(x => (br.data || []).some(b => b.id === x.brief_id && b.user_id === uid()));
    if (!el.isConnected) return;
    el.innerHTML = mine.length ? `<h2 class="h-m">Your Decision Notes</h2><ul class="reqs">${mine.map(x => `<li class="req"><div class="rh"><b>Decision Note</b><span class="tag matched">Ready</span></div><p class="mute">Shared ${esc(AS.day(x.shared_at))}</p><a class="lk" href="#/opinion/${esc(x.id)}">Read it</a></li>`).join('')}</ul>` : '';
  }

  P.add('opinion', buyerPage);
  window.BLAssessConsole = { assessTab, opinionTab, accountList, buyerPage };
  if (location.hash.startsWith('#/opinion/') || location.hash.startsWith('#/console/assess') || location.hash.startsWith('#/console/opinions')) window.BLRoute();
})();
