/* Section 6: the main menu's two small menus, Homes and About.
   Each is a button that shows or hides a list of links (the disclosure pattern, not an application menu), so it works
   with a mouse, a finger, the keyboard and a screen reader. On phones the lists fold open inside the existing Menu panel.
   Keys: Enter or Space opens and closes; Down or Up opens and moves into the list; Down, Up, Home and End move inside it;
   Escape closes the list and puts focus back on its button. Leaving the list with Tab or a click elsewhere closes it on
   larger screens. The header's Speak to us link opens the contact page with the service of the page you are on. */
(() => {
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const nav = $('#mainnav');
  if (!nav) return;
  const groups = $$('.ng', nav);
  const wide = () => matchMedia('(min-width: 901px)').matches;
  const btnOf = g => $('.ngb', g), listOf = g => $('.ngm', g), linksOf = g => $$('.ngm a', g);

  function set(g, open) {
    btnOf(g).setAttribute('aria-expanded', String(open));
    listOf(g).hidden = !open;
    g.classList.toggle('open', open);
  }
  const closeAll = except => groups.forEach(g => { if (g !== except) set(g, false); });
  const isOpen = g => btnOf(g).getAttribute('aria-expanded') === 'true';

  groups.forEach(g => {
    const b = btnOf(g);
    b.addEventListener('click', () => { const o = !isOpen(g); closeAll(g); set(g, o); });
    b.addEventListener('keydown', e => {
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      e.preventDefault();
      closeAll(g); set(g, true);
      const ls = linksOf(g); (e.key === 'ArrowDown' ? ls[0] : ls[ls.length - 1]).focus();
    });
    listOf(g).addEventListener('keydown', e => {
      const ls = linksOf(g), i = ls.indexOf(document.activeElement);
      const to = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: ls.length - 1 }[e.key];
      if (to === undefined) return;
      e.preventDefault();
      ls[(to + ls.length) % ls.length].focus();
    });
    // Tabbing out of a list closes it on larger screens; on phones the panel stays as the visitor left it.
    g.addEventListener('focusout', e => { if (wide() && isOpen(g) && !g.contains(e.relatedTarget)) set(g, false); });
    // Following a link closes its list (app.js closes the phone panel).
    listOf(g).addEventListener('click', e => { if (e.target.closest('a')) set(g, false); });
  });

  // Escape closes the open list first and returns focus to its button. Listening on the menu itself runs before
  // app.js's own Escape handler (on the document), which then closes the phone panel on a second press.
  nav.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    const g = groups.find(isOpen); if (!g) return;
    e.stopPropagation();
    set(g, false); btnOf(g).focus();
  });
  document.addEventListener('click', e => { if (wide() && !e.target.closest('#mainnav .ng')) closeAll(); });

  // A link to a place on the homepage that is already the address (for example Brickloop Selection while #discover
  // is showing) changes nothing in the address bar, so scroll there here.
  nav.addEventListener('click', e => {
    const a = e.target.closest('a[href^="#"]'); if (!a || a.dataset.lead) return;
    const h = a.getAttribute('href');
    if (h === location.hash && !h.startsWith('#/')) { const el = document.getElementById(h.slice(1)); if (el) el.scrollIntoView(); }
  });

  // The page you are on: its group button is marked too, and Speak to us carries the page's service.
  const SPEAK = { 'land-acquisition': 'land', 'retail-leasing': 'retail' };
  function sync() {
    closeAll();
    // app.js marks the links (class "on") in its own hashchange handler, which runs after this one.
    setTimeout(() => groups.forEach(g => btnOf(g).classList.toggle('on', linksOf(g).some(a => a.classList.contains('on')))), 0);
    const page = location.hash.startsWith('#/') ? location.hash.slice(2).split(/[/?]/)[0] : '';
    // 1 Jan 2027: Speak to us opens a call-back form (lead.js, data-lead="callback"); on a service page it says which service.
    const MSG = { land: 'Please call me about Land Advisory.', retail: 'Please call me about Retail Leasing.' };
    $$('[data-speak]').forEach(a => {
      a.href = SPEAK[page] ? '#/contact?service=' + SPEAK[page] : '#/contact';
      if (SPEAK[page]) a.dataset.msg = MSG[SPEAK[page]]; else delete a.dataset.msg;
    });
  }
  addEventListener('hashchange', sync);
  sync();
  window.BLNav = { closeAll };
})();
