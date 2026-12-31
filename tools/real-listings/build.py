#!/usr/bin/env python3
"""Builds the seed SQL and the missing-details report from listings.py.
Usage: python3 -I tools/real-listings/build.py  (from the repository root)"""
import json, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from listings import LISTINGS, CHECKED  # noqa: E402

def q(v):
    if v is None:
        return 'null'
    if isinstance(v, bool):
        return 'true' if v else 'false'
    if isinstance(v, int):
        return str(v)
    return "'" + str(v).replace("'", "''") + "'"

def j(v):
    return q(json.dumps(v, ensure_ascii=False)) + '::jsonb'

def amenities(r):
    if 'amenities_file' in r:
        with open(os.path.join(HERE, r['amenities_file']), encoding='utf-8') as f:
            return [x.strip() for x in f if x.strip()]
    return r.get('amenities', [])

COLS = ['name', 'developer', 'locality', 'micro_market', 'home_type', 'sales_stage', 'configuration', 'price_label', 'price_from_inr',
        'carpet_sqft_min', 'carpet_sqft_max', 'possession', 'rera_number']

def seed():
    out = ["-- 31 Dec 2026: 12 real projects as drafts, and the Bulwark Highgrove draft (p08) completed. Built by tools/real-listings/build.py",
           "-- from tools/real-listings/listings.py; report in docs/real-listings-2026-12-31.md. Run once, as the database owner (SQL editor).",
           "-- Every row is a draft and is_sample false: nothing shows on the site until it is published (real_listings_2026-12-31_publish.sql",
           "-- or the console). A row that already exists is left as it is.",
           "begin;"]
    for r in LISTINGS:
        if r.get('update'):
            continue
        vals = {c: r.get(c) for c in COLS}
        cols = ['id'] + COLS + ['amenities', 'development', 'sources', 'checked_on', 'is_sample', 'listing_state', 'accepts_enquiries', 'eoi_open']
        row = [q(r['id'])] + [q(vals[c]) for c in COLS] + [j(amenities(r)), j(r.get('development', {})), j(r['sources']), q(CHECKED) + '::date',
                                                         'false', "'draft'", 'true', 'false']
        out.append(f"-- {r['group']}: {r['name']}")
        out.append(f"insert into public.projects ({', '.join(cols)})\nvalues ({', '.join(row)})\non conflict (id) do nothing;")
    for r in LISTINGS:
        if not r.get('update'):
            continue
        sets = [f"{c} = {q(r[c])}" for c in ['configuration', 'price_label', 'price_from_inr', 'rera_number'] if c in r]
        # A sample's Life Profile must be cleared before it becomes a real listing (validate_life_profile); p08 has none set.
        sets += [f"sources = {j(r['sources'])}", f"checked_on = {q(CHECKED)}::date", 'life_profile = null', 'is_sample = false']
        out.append(f"-- {r['group']}: {r['name']} (completes the existing draft)")
        out.append(f"update public.projects set {', '.join(sets)}\n where id = {q(r['id'])} and listing_state = 'draft';")
    out.append('commit;')
    return '\n'.join(out) + '\n'

def publish():
    ids = [r['id'] for r in LISTINGS if r.get('ready')]
    return '\n'.join([
        "-- 31 Dec 2026: publish the real listings that meet the publish rule (developer price and configurations, a source, checked today).",
        "-- Run after real_listings_2026-12-31.sql, only on Suraj's yes. Moves each draft to review and then to published, the same",
        "-- path the console uses. Once any real listing is published, the site shows only real listings and the samples drop out.",
        "begin;",
        f"update public.projects set listing_state = 'in_review' where id in ({', '.join(q(i) for i in ids)}) and listing_state = 'draft' and not is_sample;",
        f"update public.projects set listing_state = 'published' where id in ({', '.join(q(i) for i in ids)}) and listing_state = 'in_review';",
        "commit;"]) + '\n'

def report():
    ready = [r for r in LISTINGS if r.get('ready')]
    drafts = [r for r in LISTINGS if not r.get('ready')]
    L = ['# Real listings: what is in, and what is missing (31 Dec 2026)', '',
         'Suraj asked on 31 Dec 2026 for 13 real projects. Each was looked up on 31 Dec 2026 on the developer\'s site, the developer\'s press release, '
         'K-RERA records and broker portals. Nothing was assumed: a value no source states is left blank and listed below. Brochures are left out, as asked.', '',
         'A listing goes on the site only with values from the developer or K-RERA. Values that only broker sites report are listed under "Brokers say" '
         'for you to confirm; they are not on any listing that would be published.', '',
         f'**Ready to publish ({len(ready)}):** ' + ', '.join(r['name'] for r in ready) + '.', '',
         f'**Kept as drafts ({len(drafts)}):** ' + ', '.join(r['name'] for r in drafts) + '. An EOI listing needs no K-RERA number (it comes at launch) but needs an expected launch price to publish. None of the six developers has published one; broker sites quote figures for five, listed below.', '',
         '**Images:** no developer photos were copied, since their reuse is not clearly allowed. Each listing shows the site\'s own pen-and-ink drawing for its type, '
         'labelled "Illustrative sketch, not a photograph of this property". Real photos or renders can be added in the console from each developer\'s channel partner kit. '
         'For SOBHA OneWorld, the 22 images made from the sales deck you shared on 27 Dec are ready in the project files (not uploaded).', '']
    for g in ['EOI', 'New launches', 'Ready to move in', 'Plotted developments']:
        L += [f'## {g}', '']
        for r in [x for x in LISTINGS if x['group'] == g]:
            state = 'Ready to publish' if r.get('ready') else 'Draft'
            L += [f"### {r['name']} ({state})", '']
            filled = [(k, r[k]) for k in ['developer', 'locality', 'micro_market', 'configuration', 'price_label', 'possession', 'rera_number'] if r.get(k)]
            if filled:
                L.append('Filled in: ' + '; '.join(f'{k.replace("_", " ")} {v}' for k, v in filled) + '.')
                L.append('')
            if r['missing']:
                L.append('Missing or not confirmed:')
                L += [f'- {m}' for m in r['missing']]
                L.append('')
            if r['broker']:
                L.append('Brokers say (not used on the listing):')
                L += [f'- {b}' for b in r['broker']]
                L.append('')
            for n in r['notes']:
                L += [n, '']
            L.append('Sources: ' + ' · '.join(f'<{s}>' for s in r['sources']))
            L.append('')
    L += ['## For every listing', '',
          '- EOI intake is off on all of them: the EOI type (online or offline, paid or not) and the developer\'s receiving channel are not known yet.',
          '- No "Why we selected it" or compromise notes: those are a Super Admin\'s to write.',
          '- No map pins: no developer gives coordinates, so the schematic map shows.', '',
          '## Partner logos', '',
          'Not added. Using a company\'s logo on Our Partners suggests a relationship, so it needs that company\'s permission. None of the developers '
          'publishes logo terms that allow it: SOBHA\'s site has a press kit with its logo but gives no usage terms, and Brigade, Godrej and the others offer none. '
          'The page already shows an approved logo in place of the name once a file is added (LOGOS in pages.js, files in img/partners/). '
          'As their channel partner, Brickloop can ask each developer\'s marketing team for its logo and written OK.', '',
          '## Brochure requests', '',
          'The project page and the request form now say the brochure is not on the site yet and will be mailed to the customer\'s email on request. '
          'Each request still goes to the CRM as before, and now also queues an email to hoysalasbengaluru@gmail.com with the project, name, email, mobile and reference '
          '(supabase/migrations/20261231040000_brochure_notify.sql, Edge Function brochure-notify).', '',
          'What is missing for the email to send: a Resend account with brickloop.co.in verified (sender info@brickloop.co.in, your choice on 25 Dec), and its API key saved '
          'as the Edge Function secret RESEND_API_KEY. Until then requests are saved and queued, and the emails go out once the key is set. No account was set up for you.', '']
    return '\n'.join(L)

if __name__ == '__main__':
    root = os.path.dirname(os.path.dirname(HERE))
    with open(os.path.join(root, 'supabase/seed/real_listings_2026-12-31.sql'), 'w', encoding='utf-8') as f:
        f.write(seed())
    with open(os.path.join(root, 'supabase/seed/real_listings_2026-12-31_publish.sql'), 'w', encoding='utf-8') as f:
        f.write(publish())
    with open(os.path.join(root, 'docs/real-listings-2026-12-31.md'), 'w', encoding='utf-8') as f:
        f.write(report())
    print('built', len(LISTINGS), 'listings')
