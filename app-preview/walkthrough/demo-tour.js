/* Walkthrough: the "Viewing as" switch, and group cards that switch to that group's sample person. */
(() => {
  const sel = document.getElementById('viewAs'), A = window.BLAcct, D = window.BLDemo;
  if (!sel || !A || !D) return;
  const PICK = { buyers: 'u-asha', investors: 'u-karan', land: 'u-rahul', commercial: 'u-meera', partners: 'u-sunil', team: 'u-anil' };
  async function become(id, view, go = true) {
    D.as(id || null); A.setView(view || ''); await A.reload();
    sel.value = (id || '') + '|' + (view || '');
    if (!go) return;
    const to = !id ? '#/for' : view === 'team' ? '#/console/today' : '#/for/' + view;
    if (location.hash === to) window.BLRoute(); else location.hash = to;
    window.scrollTo(0, 0);
  }
  sel.addEventListener('change', () => { const [id, view] = sel.value.split('|'); become(id, view); });
  document.addEventListener('click', e => {
    const a = e.target.closest('[data-group]'); if (!a) return;
    e.preventDefault(); const g = a.dataset.group; become(PICK[g], g);
  });
  sel.value = 'u-asha|buyers';
})();
