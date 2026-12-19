-- Bangalore assessment: 32 checks in 7 areas, Green/Yellow/Red ratings, the Brickloop Score and the Growth outlook.
-- Extends 20261217134548_homebuyer_assessments. Rollback: supabase/rollback/20261219115602_bangalore_assessment_down.sql.
-- After applying, run supabase/seed/qa_assessments.sql to rebuild the hidden QA cases on the 32 checks.

-- Only hidden QA cases may exist: their check numbers change meaning, so they are removed and rebuilt by the seed.
do $$
begin
  if exists (select 1 from public.assessments where not is_qa) then
    raise exception 'a real assessment exists: its 12-check findings must be mapped by hand before this migration runs';
  end if;
end $$;
delete from public.assessments where is_qa;

-- A sixth evidence label for the growth checks. Postgres cannot use a new enum value in the transaction that adds it,
-- so everything below compares evidence_status as text.
alter type public.evidence_status add value if not exists 'market_data';

create type public.check_rating as enum ('green', 'yellow', 'red', 'not_applicable');
create type public.check_applies as enum ('yes', 'no', 'rarely', 'ready', 'building');
create type public.snapshot_state as enum ('draft', 'approved', 'superseded');
create type public.infra_kind as enum ('metro', 'suburban_rail', 'road', 'business_park', 'other');
create type public.infra_status as enum ('operating', 'under_construction', 'sanctioned', 'proposed', 'announced');

-- ---------- The 32 checks ----------
-- applies: yes; no (pre-set Not applicable); rarely (asked, often Not applicable); ready (ready homes only); building (until complete).
create table public.assessment_checks (
  n smallint primary key check (n between 1 and 32),
  area_no smallint not null check (area_no between 1 and 7),
  area text not null,
  title text not null,
  short text not null,
  what text not null,
  apartment public.check_applies not null,
  villa public.check_applies not null,
  plot public.check_applies not null,
  plot_note text,
  gate boolean not null default false,
  weight smallint generated always as (case when gate then 2 else 1 end) stored,
  feeds text not null check (feeds in ('score', 'growth')),
  green text not null,
  yellow text not null,
  red text not null
);
insert into public.assessment_checks (n, area_no, area, title, short, what, apartment, villa, plot, plot_note, gate, feeds, green, yellow, red) values
  (1, 1, 'Land and title', 'Khata and e-Khata', 'Khata', 'A-khata or B-khata, and whether an e-Khata is issued for this property or each flat', 'yes', 'yes', 'yes', null, true, 'score', 'A-khata with e-Khata issued', 'A-khata, e-Khata applied for and not yet issued', 'B-khata on a multi-unit building, or no khata'),
  (2, 1, 'Land and title', 'Title chain and encumbrance', 'Title chain', 'RTC and mutation records, 30-year EC from Kaveri, PTCL restrictions, and a qualified lawyer’s written opinion', 'yes', 'yes', 'yes', null, true, 'score', 'Clean 30-year EC, mutation matches, lawyer’s opinion clear', 'Lawyer’s opinion pending, or a loan charge the developer will close at registration', 'Break in the chain, a live suit, or PTCL restriction'),
  (3, 1, 'Land and title', 'Land conversion and zoning', 'Conversion and zoning', 'Conversion order for the whole parcel, and the land use allowed under the Revised Master Plan 2015', 'yes', 'yes', 'yes', null, true, 'score', 'Conversion order for the whole parcel, residential use allowed', 'Conversion covers the parcel but an order is awaited for a small part', 'No conversion, or the zone does not allow housing'),
  (4, 1, 'Land and title', 'Acquisition and road widening', 'Acquisition', 'Any BDA, KIADB or road-widening notice on the land', 'yes', 'yes', 'yes', null, true, 'score', 'No notice found in BDA, KIADB or road records', 'A widening line touches the boundary but not the buildings or plots', 'An acquisition notice covers the land'),
  (5, 1, 'Land and title', 'Ownership structure', 'Ownership structure', 'Landowner and developer shares under a joint development, the buyer’s undivided share, and the deed of declaration', 'yes', 'yes', 'rarely', 'JD layouts only', false, 'score', 'Developer’s share confirmed for this home, undivided share stated', 'Undivided share missing from the draft agreement', 'Home sits in the landowner’s share but is sold by the developer without the landowner’s consent'),
  (6, 2, 'Approvals and building', 'Promoter, phase and K-RERA', 'Promoter, phase, K-RERA', 'The promoter and selling entity match the papers, and the K-RERA number, phase and completion date', 'yes', 'yes', 'yes', null, true, 'score', 'Names and phase match the K-RERA entry', 'Completion date on K-RERA later than the sales date', 'Seller is not the registered promoter, or a required registration is missing'),
  (7, 2, 'Approvals and building', 'Plan approval and jurisdiction', 'Plan approval', 'Which body approves here (GBA corporation, BDA, BMRDA, BIAAPA or panchayat), the approved plan for this tower or plot, and the commencement certificate', 'yes', 'yes', 'yes', 'Layout approval', true, 'score', 'Approved plan matches the tower or plot, commencement certificate issued', 'Plan revision applied for and pending', 'Floors or units beyond the approved plan'),
  (8, 2, 'Approvals and building', 'Height, fire and airport clearances', 'Clearances', 'Fire clearance for buildings 21 m and taller, and airport height clearance where the site is in an airport zone', 'yes', 'rarely', 'no', null, false, 'score', 'Fire and airport clearances in hand where needed', 'Clearance applied for on a building still below the height that needs it', 'Building above 21 m with no fire clearance, or above the airport height limit'),
  (9, 2, 'Approvals and building', 'Occupancy certificate scope', 'OC scope', 'Exactly which towers or buildings the full or partial OC covers', 'ready', 'ready', 'no', null, true, 'score', 'OC names this tower', 'Partial OC that excludes common areas still being built', 'Ready home sold with no OC for its tower'),
  (10, 2, 'Approvals and building', 'Home loan approvals', 'Home loans', 'Which banks have approved loans for this project', 'yes', 'yes', 'yes', null, false, 'score', 'Two or more major banks approved', 'One bank only', 'No bank will lend on it'),
  (11, 3, 'Water, drains and environment', 'Lake buffers', 'Lake buffers', 'Distance to the nearest lake against the 2026 buffer for that lake’s size, and against the older 30 m line', 'yes', 'yes', 'yes', null, true, 'score', 'Outside the 2026 buffer and the older 30 m line', 'Outside the 2026 buffer but inside the old 30 m line', 'Inside the current lake buffer'),
  (12, 3, 'Water, drains and environment', 'Stormwater drains', 'Stormwater drains', 'Any rajakaluve (stormwater drain) on or beside the site: distance against the 2025 buffers, any drain covered, narrowed or diverted on the land, and whether it overflows nearby', 'yes', 'yes', 'yes', null, true, 'score', 'No drain on or beside the site, or outside the 2025 buffer with the drain flowing clear', 'Outside the buffer, but the drain alongside overflows in heavy rain or a culvert on the approach chokes', 'Building or plot inside the current drain buffer, or a drain covered, narrowed or diverted on the land'),
  (13, 3, 'Water, drains and environment', 'Flood history', 'Flood history', 'Whether the site, its basement or its approach road flooded in recent monsoons, from residents, news reports and civic flood lists', 'yes', 'yes', 'yes', null, false, 'score', 'No flooding found at the site or approach', 'Approach road floods for a few hours in heavy rain', 'The site or basement flooded'),
  (14, 3, 'Water, drains and environment', 'Water source', 'Water source', 'Cauvery connection from the water board, or reliance on borewells and tankers, including in summer', 'yes', 'yes', 'yes', null, false, 'score', 'Cauvery connection in place or sanctioned', 'Borewell with a tanker backup plan for summer', 'Tankers only, with no source sanctioned'),
  (15, 3, 'Water, drains and environment', 'Sewage and power', 'Sewage and power', 'A sewage treatment plant approved and running, the BESCOM connection, and promised backup', 'yes', 'yes', 'yes', 'Layout lines only', false, 'score', 'STP running, BESCOM connection in place', 'STP or connection applied for, on track for handover', 'No STP where one is required'),
  (16, 4, 'Developer record', 'Delivery record', 'Delivery record', 'Promised and actual handover dates on two comparable completed projects', 'yes', 'yes', 'yes', null, false, 'score', 'Two comparable projects handed over on time or close to it', 'One delay of over a year, explained', 'Repeated long delays or stalled projects'),
  (17, 4, 'Developer record', 'Progress and possession', 'Progress', 'Stage on site against the K-RERA completion date', 'building', 'building', 'building', 'Layout works', false, 'score', 'Site stage matches the K-RERA date', 'Behind by a few months', 'Work stopped or far behind with no revised date'),
  (18, 4, 'Developer record', 'Disputes and finances', 'Disputes and finances', 'K-RERA complaints and orders, eCourts cases, and NCLT insolvency cases against the promoter', 'yes', 'yes', 'yes', null, false, 'score', 'No material complaints or cases', 'A few K-RERA complaints, being resolved', 'An NCLT insolvency case or a stay on this project'),
  (19, 5, 'Price and terms', 'All-in cost and guidance value', 'All-in cost', 'Dated quote, every mandatory charge, stamp duty and registration on the higher of price or guidance value, and handover charges', 'yes', 'yes', 'yes', null, false, 'score', 'Every mandatory charge priced in a dated quote', 'A mandatory charge listed without an amount', 'Charges in the agreement that the quote left out'),
  (20, 5, 'Price and terms', 'Area and parking', 'Area and parking', 'Carpet area against super built-up area, and the parking allotted', 'yes', 'yes', 'yes', 'Plot area only', false, 'score', 'Carpet area stated, loading in the usual range, covered parking allotted', 'High loading, or open parking only', 'Carpet area not disclosed'),
  (21, 5, 'Price and terms', 'Comparable value', 'Comparable value', 'Two or three nearby homes on the same area basis and stage', 'yes', 'yes', 'yes', null, false, 'score', 'Price in line with two or three good comparables', 'Above comparables with a reason (finish, location)', 'Well above comparables with no reason'),
  (22, 5, 'Price and terms', 'EOI, booking and withdrawal terms', 'EOI and booking terms', 'Who is paid, how much, refund and cancellation terms, and any gap with what sales said', 'yes', 'yes', 'yes', null, false, 'score', 'Written refund terms, payment to the developer’s account', 'Refund terms only stated by sales', 'Payment asked to a person or an account not the developer’s'),
  (23, 6, 'Location and daily life', 'Access and commute today', 'Access and commute today', 'Approach road and a rush-hour trip to the main job hubs, as it is now, with no future road or metro counted', 'yes', 'yes', 'yes', null, false, 'score', 'Good approach, reasonable rush-hour trip observed', 'Long or congested trip to the main job hubs today', 'Access only through a disputed or private road'),
  (24, 6, 'Location and daily life', 'Daily living conditions', 'Daily living', 'Noise, neighbouring land use, nearby construction and essentials, by tower or side', 'yes', 'yes', 'yes', null, false, 'score', 'Nothing material observed', 'Construction next door for a year or two', 'Permanent nuisance such as a landfill or quarry'),
  (25, 6, 'Location and daily life', 'Schools, hospitals and shops', 'Schools, hospitals and shops', 'Distance to schools, a multi-speciality hospital, groceries and daily needs, and whether any promised inside the project exist yet', 'yes', 'yes', 'yes', null, false, 'score', 'All within about 5 km', 'One of them further away, or promised inside the project and not yet built', 'The brochure claims schools or a hospital nearby that do not exist'),
  (26, 7, 'Growth and rental potential', 'Metro and suburban rail', 'Metro and suburban rail', 'Nearest station on operating lines and on lines being built, sanctioned or proposed, with walking or driving distance and each line’s status from BMRCL or K-RIDE', 'yes', 'yes', 'yes', null, false, 'growth', 'Station within about 1 km on a line that is operating, or being built with money set aside and an official date', 'Station 1 to 3 km away, or within 1 km on a line that is sanctioned but not started. No line nearby and none claimed is also Yellow', 'The price or brochure relies on a line that is only proposed or announced, or states a status the official source contradicts'),
  (27, 7, 'Growth and rental potential', 'Roads and other projects coming', 'Roads and projects coming', 'Ring roads (PRR or Bengaluru Business Corridor, STRR), flyovers, widening and other public projects near the site, each with its status, funding and official date', 'yes', 'yes', 'yes', null, false, 'growth', 'The roads that serve the site are built, or being built with land and money in place', 'The price partly relies on a sanctioned or tendered road still acquiring land', 'The price relies on a road with no land acquired or no funding, or the brochure misstates its status'),
  (28, 7, 'Growth and rental potential', 'Jobs and commercial growth', 'Jobs and commercial growth', 'Tech parks, SEZs and offices running or being built within commuting distance, land zoned commercial or mixed use nearby, and large employers moving in or out', 'yes', 'yes', 'yes', null, false, 'growth', 'An established job hub within about 45 minutes at rush hour, and new offices being built', 'Jobs depend mainly on parks or SEZs that are approved but not built', 'The price relies on a park with no approval, or a main employer nearby is leaving'),
  (29, 7, 'Growth and rental potential', 'Supply and unsold stock', 'Supply and unsold stock', 'Homes launched within about 3 km, unsold stock in the corridor and how long it takes to sell, this project’s own unsold units, and phases still to launch', 'yes', 'yes', 'yes', null, false, 'growth', 'Corridor stock sells as fast as the city average or faster, and nearby launches are not outpacing sales', 'Corridor sells slower than the city average, large launches are coming nearby, or many of this project’s units are unsold a year after launch', 'Corridor stock would take more than twice the city average to sell, or unsold stock has risen for four quarters in a row with launches ahead of sales'),
  (30, 7, 'Growth and rental potential', 'Price history', 'Price history', 'How resale and new-launch prices in the corridor moved over 3, 5 and 10 years against the city, and the guidance value trend', 'yes', 'yes', 'yes', null, false, 'growth', 'Corridor prices beat the city over five years, with steady sales', 'Prices moved in line with the city, or less than three years of data', 'Resale prices flat or falling over three years, or this launch price well above recent resales nearby'),
  (31, 7, 'Growth and rental potential', 'Rental demand and yield', 'Rental demand and yield', 'Rents for similar homes, gross yield on the all-in cost, how fast homes let, and who rents here', 'yes', 'yes', 'no', null, false, 'growth', 'Yield at or above the corridor’s usual level, and similar homes let within a month', 'Yield below the corridor’s usual level, or homes take one to three months to let', 'Few tenants: similar homes sit empty for more than three months'),
  (32, 7, 'Growth and rental potential', 'Resale liquidity', 'Resale liquidity', 'How many resales happen in this or similar projects nearby, how long they take, and the gap to new-launch prices', 'yes', 'yes', 'yes', null, false, 'growth', 'Regular resales in this or similar projects, close to new-launch prices', 'Few resales, or resales well below new-launch prices', 'Almost no resale market, or resales unsold for many months');

-- ---------- Corridor market data, shared by every project in a corridor ----------
create table public.market_areas (
  id text primary key check (id ~ '^[a-z0-9-]{2,60}$'),
  name text not null unique check (char_length(btrim(name)) between 2 and 80),
  localities text[] not null default '{}',
  note text check (char_length(note) <= 600),
  -- QA corridors and their data are hidden from the public, like QA assessments
  is_qa boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.project_markets (
  project_id text primary key references public.projects (id) on delete cascade,
  market_area_id text not null references public.market_areas (id) on delete restrict
);
create index project_markets_area_idx on public.project_markets (market_area_id);

-- Past figures only, each with its sources. No forecasts. Unknown figures stay null.
create table public.market_snapshots (
  id uuid primary key default gen_random_uuid(),
  market_area_id text not null references public.market_areas (id) on delete cascade,
  as_of date not null,
  state public.snapshot_state not null default 'draft',
  -- Which level the price figures describe: the corridor itself or the whole city
  price_level text not null default 'city' check (price_level in ('corridor', 'city')),
  price_change_3y_pct numeric(6, 1),
  price_change_5y_pct numeric(6, 1),
  city_price_change_5y_pct numeric(6, 1),
  rate_low_inr_sqft integer check (rate_low_inr_sqft >= 0),
  rate_high_inr_sqft integer check (rate_high_inr_sqft >= 0),
  rent_low_inr integer check (rent_low_inr >= 0),
  rent_high_inr integer check (rent_high_inr >= 0),
  rent_note text check (char_length(rent_note) <= 200),
  unsold_units integer check (unsold_units >= 0),
  months_to_sell numeric(5, 1) check (months_to_sell >= 0),
  city_months_to_sell numeric(5, 1) check (city_months_to_sell >= 0),
  launches_12m integer check (launches_12m >= 0),
  resales_12m integer check (resales_12m >= 0),
  summary text check (char_length(summary) <= 600),
  -- [{"name": "...", "url": "https://...", "dated": "2026-11-28", "covers": "..."}]
  sources jsonb not null default '[]'::jsonb check (jsonb_typeof(sources) = 'array' and pg_column_size(sources) < 16000),
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  approved_by uuid references auth.users (id) on delete set null,
  approved_at timestamptz,
  constraint snapshot_rates check (rate_low_inr_sqft is null or rate_high_inr_sqft is null or rate_low_inr_sqft <= rate_high_inr_sqft),
  constraint snapshot_rents check (rent_low_inr is null or rent_high_inr is null or rent_low_inr <= rent_high_inr)
);
create unique index market_snapshots_one_approved on public.market_snapshots (market_area_id) where state = 'approved';
create index market_snapshots_area_idx on public.market_snapshots (market_area_id, as_of desc);

-- Metro lines, roads and job hubs count for what has happened to them, not what was announced.
create table public.infra_projects (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 2 and 120),
  kind public.infra_kind not null,
  status public.infra_status not null,
  official_source text not null check (char_length(btrim(official_source)) between 2 and 120),
  source_url text check (source_url is null or source_url ~ '^https://'),
  target text check (char_length(target) <= 80),
  last_checked date not null,
  note text check (char_length(note) <= 400),
  is_qa boolean not null default false,
  updated_by uuid default auth.uid() references auth.users (id) on delete set null,
  updated_at timestamptz not null default now()
);
create table public.infra_areas (
  infra_id uuid not null references public.infra_projects (id) on delete cascade,
  market_area_id text not null references public.market_areas (id) on delete cascade,
  primary key (infra_id, market_area_id)
);
create index infra_areas_area_idx on public.infra_areas (market_area_id);
create table public.project_infra (
  project_id text not null references public.projects (id) on delete cascade,
  infra_id uuid not null references public.infra_projects (id) on delete cascade,
  distance_km numeric(5, 1) check (distance_km >= 0),
  note text check (char_length(note) <= 200),
  primary key (project_id, infra_id)
);
create index project_infra_infra_idx on public.project_infra (infra_id);

-- ---------- Findings: a colour per check ----------
alter table public.assessment_findings drop constraint assessment_findings_check_no_check;
alter table public.assessment_findings add constraint assessment_findings_check_fk foreign key (check_no) references public.assessment_checks (n);
alter table public.assessment_findings add column rating public.check_rating;
alter table public.assessment_findings add column snapshot_id uuid references public.market_snapshots (id) on delete restrict;
create index assessment_findings_snapshot_idx on public.assessment_findings (snapshot_id);
comment on column public.assessment_findings.finding is 'Read-only since the 32-check rebuild. Kept until the pilot ends; replaced by rating.';
alter table public.assessment_findings
  -- Awaiting evidence can never carry a colour
  add constraint rating_not_awaiting check (not (evidence_status::text = 'awaiting' and rating in ('green', 'yellow', 'red'))),
  -- A developer's or seller's word alone is never better than Yellow
  add constraint rating_seller_not_green check (not (evidence_status::text = 'stated_by_seller' and rating = 'green')),
  -- A Red names the action and who owns it
  add constraint rating_red_action check (rating is distinct from 'red'
    or (char_length(btrim(coalesce(open_action, ''))) > 0 and char_length(btrim(coalesce(action_owner, ''))) > 0)),
  add constraint rating_na_reason check (rating is distinct from 'not_applicable' or char_length(btrim(coalesce(na_reason, ''))) > 0),
  -- Market data is for the growth checks and always names its corridor snapshot
  add constraint rating_market_data check (evidence_status::text <> 'market_data' or (check_no between 26 and 32 and snapshot_id is not null));

-- ---------- Versions: the stored results, filled only by approve_assessment ----------
alter table public.assessment_versions
  add column score smallint check (score between 0 and 100),
  add column band text,
  add column red_count smallint,
  add column gate_red_count smallint,
  add column checked_count smallint,
  add column applicable_count smallint,
  add column red_checks smallint[],
  add column growth_score smallint check (growth_score between 0 and 100),
  add column growth_band text,
  add column growth_red_count smallint,
  add column growth_checked_count smallint,
  add column growth_applicable_count smallint,
  add column growth_red_checks smallint[],
  add column growth_data_on date,
  add column scope_scores jsonb;

-- ---------- Applicability ----------
-- Why a check does not apply to this kind of property at this stage, or null when it applies.
create function private.check_na_reason(n smallint, kind public.property_kind, stage public.sales_stage) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when ap = 'no' and kind = 'plot' and c.n = 8 then 'A plot has no building to clear for height or fire.'
    when ap = 'no' and kind = 'plot' and c.n = 9 then 'A plot has no occupancy certificate.'
    when ap = 'no' and kind = 'plot' and c.n = 31 then 'Rent is not rated for plots.'
    when ap = 'no' then 'This check does not apply to this kind of property.'
    when ap = 'ready' and stage is distinct from 'ready_to_move' then 'Checked once the homes are complete.'
    when ap = 'building' and stage = 'ready_to_move' then 'Construction is complete.'
  end
  from (select c.n, case kind when 'apartment' then c.apartment when 'villa' then c.villa else c.plot end as ap
          from public.assessment_checks c where c.n = check_na_reason.n) c;
$$;

-- ---------- The Brickloop Score and the Growth outlook ----------
-- The colour that counts for each check, for the whole phase or for one tower, building, plot or unit.
-- Not yet checked is null. Market data older than six months, or not approved, counts as not yet checked.
-- Whole phase: a Red anywhere in the phase counts; a narrower row left unrated counts as not yet checked.
-- One scope: its own row; if other scopes of the same kind have rows and this one has none, not yet checked; else the phase row.
create function private.effective_ratings(v uuid, s_kind public.scope_kind default 'phase', s_ref text default null, at date default current_date)
returns table (n smallint, rating text, data_on date)
language sql stable security definer set search_path = '' as $$
  with f as (
    select f.check_no, f.scope_kind, lower(btrim(coalesce(f.scope_ref, ''))) as ref,
           case when f.rating is null then null
                when f.evidence_status::text = 'market_data'
                     and not exists (select 1 from public.market_snapshots s where s.id = f.snapshot_id
                                      and s.state in ('approved', 'superseded') and s.as_of >= (at - interval '6 months')::date) then null
                when f.rating = 'not_applicable' then 'na' else f.rating::text end as r,
           case when f.evidence_status::text = 'market_data' and f.rating in ('green', 'yellow', 'red')
                then (select s.as_of from public.market_snapshots s where s.id = f.snapshot_id) end as d
      from public.assessment_findings f where f.version_id = v
  ), pick as (
    select c.n,
      case when s_kind = 'phase' then (
        select case when bool_and(x.r = 'na') then 'na'
                    when bool_or(x.r = 'red') then 'red'
                    when bool_or(x.r is null) then null
                    when bool_or(x.r = 'yellow') then 'yellow' else 'green' end
          from f x where x.check_no = c.n
           and not (x.scope_kind = 'phase' and x.r is null and exists (select 1 from f y where y.check_no = c.n and y.scope_kind <> 'phase')))
      else coalesce(
        (select case when x.r is null then 'none' else x.r end from f x where x.check_no = c.n and x.scope_kind = s_kind and x.ref = lower(btrim(coalesce(s_ref, '')))),
        (select 'none' from f x where x.check_no = c.n and x.scope_kind = s_kind limit 1),
        (select coalesce(x.r, 'none') from f x where x.check_no = c.n and x.scope_kind = 'phase'))
      end as r,
      case when s_kind = 'phase' then (select min(x.d) from f x where x.check_no = c.n)
      else coalesce((select x.d from f x where x.check_no = c.n and x.scope_kind = s_kind and x.ref = lower(btrim(coalesce(s_ref, '')))),
                    (select x.d from f x where x.check_no = c.n and x.scope_kind = 'phase' and not exists (select 1 from f y where y.check_no = c.n and y.scope_kind = s_kind)))
      end as d
    from public.assessment_checks c
  )
  select n, nullif(r, 'none'), d from pick;
$$;

create function private.score_band(s integer) returns text language sql immutable as $$
  select case when s is null then null when s >= 80 then 'strong' when s >= 60 then 'workable' when s >= 30 then 'resolve' else 'hold' end;
$$;
create function private.growth_band(s integer) returns text language sql immutable as $$
  select case when s is null then null when s >= 80 then 'strong' when s >= 60 then 'mixed' when s >= 30 then 'weak' else 'warning' end;
$$;

-- Score (checks 1 to 25): Green 100, Yellow 50, Red or not yet checked 0; gate checks weigh 2; Not applicable left out.
-- Capped at 49 by any Red and at 29 by a Red on a gate. Shown only when every applicable gate is rated and at least
-- 80% of the other applicable checks are. Growth outlook (26 to 32): equal weights, capped at 49 by any Red, shown when
-- all but one applicable check is rated. Whole numbers are rounded down.
create function private.version_result(v uuid, s_kind public.scope_kind default 'phase', s_ref text default null, at date default current_date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  r record; out jsonb;
  app int := 0; rated int := 0; g_app int := 0; g_rated int := 0; o_app int := 0; o_rated int := 0;
  wsum int := 0; psum int := 0; reds smallint[] := '{}'; gate_reds int := 0; raw int; cap int; sc int;
  gw_app int := 0; gw_rated int := 0; gw_sum int := 0; greds smallint[] := '{}'; graw int; gsc int; gdata date;
begin
  for r in select c.n, c.gate, c.weight, c.feeds, e.rating, e.data_on
             from private.effective_ratings(v, s_kind, s_ref, at) e join public.assessment_checks c on c.n = e.n order by c.n loop
    continue when r.rating = 'na';
    if r.feeds = 'score' then
      app := app + 1; wsum := wsum + r.weight;
      if r.gate then g_app := g_app + 1; else o_app := o_app + 1; end if;
      if r.rating is not null then
        rated := rated + 1;
        if r.gate then g_rated := g_rated + 1; else o_rated := o_rated + 1; end if;
      end if;
      psum := psum + r.weight * case r.rating when 'green' then 100 when 'yellow' then 50 else 0 end;
      if r.rating = 'red' then reds := reds || r.n; if r.gate then gate_reds := gate_reds + 1; end if; end if;
    else
      gw_app := gw_app + 1;
      if r.rating is not null then gw_rated := gw_rated + 1; end if;
      gw_sum := gw_sum + case r.rating when 'green' then 100 when 'yellow' then 50 else 0 end;
      if r.rating = 'red' then greds := greds || r.n; end if;
      if r.data_on is not null then gdata := least(coalesce(gdata, r.data_on), r.data_on); end if;
    end if;
  end loop;
  raw := case when wsum > 0 then floor(psum::numeric / wsum)::int end;
  cap := case when gate_reds > 0 then 29 when cardinality(reds) > 0 then 49 else 100 end;
  sc := case when raw is not null and g_rated = g_app and o_rated * 5 >= o_app * 4 then least(raw, cap) end;
  graw := case when gw_app > 0 then floor(gw_sum::numeric / gw_app)::int end;
  gsc := case when graw is not null and gw_rated >= gw_app - 1 then least(graw, case when cardinality(greds) > 0 then 49 else 100 end) end;
  return jsonb_build_object(
    'score', sc, 'band', private.score_band(sc), 'raw', raw, 'red_count', cardinality(reds), 'gate_red_count', gate_reds,
    'checked', rated, 'applicable', app, 'red_checks', to_jsonb(reds),
    'growth_score', gsc, 'growth_band', private.growth_band(gsc), 'growth_raw', graw, 'growth_red_count', cardinality(greds),
    'growth_checked', gw_rated, 'growth_applicable', gw_app, 'growth_red_checks', to_jsonb(greds), 'growth_data_on', gdata);
end $$;

-- Staff preview of a draft's result, marked not public in the console.
create function public.assessment_result(v uuid, scope public.scope_kind default 'phase', scope_label text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_staff() then raise exception 'not allowed'; end if;
  return private.version_result(v, coalesce(scope, 'phase'), scope_label, current_date);
end $$;

-- Writes the stored results on a version. Called only by approve_assessment.
create function private.store_results(v uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare p jsonb; scopes jsonb;
begin
  p := private.version_result(v, 'phase', null, current_date);
  select coalesce(jsonb_agg(jsonb_build_object('kind', k, 'ref', ref) || private.version_result(v, k, ref, current_date) order by k, ref), '[]'::jsonb)
    into scopes
    from (select distinct on (f.scope_kind, lower(btrim(f.scope_ref))) f.scope_kind as k, btrim(f.scope_ref) as ref
            from public.assessment_findings f where f.version_id = v and f.scope_kind <> 'phase'
           order by f.scope_kind, lower(btrim(f.scope_ref)), f.scope_ref) s;
  update public.assessment_versions set
    score = (p ->> 'score')::smallint, band = p ->> 'band', red_count = (p ->> 'red_count')::smallint,
    gate_red_count = (p ->> 'gate_red_count')::smallint, checked_count = (p ->> 'checked')::smallint,
    applicable_count = (p ->> 'applicable')::smallint,
    red_checks = array(select jsonb_array_elements_text(p -> 'red_checks')::smallint),
    growth_score = (p ->> 'growth_score')::smallint, growth_band = p ->> 'growth_band',
    growth_red_count = (p ->> 'growth_red_count')::smallint, growth_checked_count = (p ->> 'growth_checked')::smallint,
    growth_applicable_count = (p ->> 'growth_applicable')::smallint,
    growth_red_checks = array(select jsonb_array_elements_text(p -> 'growth_red_checks')::smallint),
    growth_data_on = (p ->> 'growth_data_on')::date,
    scope_scores = scopes
  where id = v;
end $$;

-- ---------- Guards ----------
create or replace function public.assessment_findings_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(current_setting('bl.assess_action', true), '') = 'on' or auth.uid() is null then
    return coalesce(new, old);
  end if;
  if tg_op = 'DELETE' then
    if old.scope_kind = 'phase' then raise exception 'the thirty-two standard checks cannot be removed'; end if;
    return old;
  end if;
  if tg_op = 'UPDATE' and (new.version_id is distinct from old.version_id or new.check_no is distinct from old.check_no
     or (old.scope_kind = 'phase') <> (new.scope_kind = 'phase')) then
    raise exception 'a finding cannot move to another check or version';
  end if;
  if tg_op = 'INSERT' and new.scope_kind = 'phase' then
    raise exception 'the thirty-two standard checks are created with the assessment';
  end if;
  if new.evidence_status::text = 'market_data' and new.snapshot_id is not null
     and not exists (select 1 from public.market_snapshots s where s.id = new.snapshot_id and s.state in ('approved', 'superseded')) then
    raise exception 'market data must come from an approved corridor snapshot';
  end if;
  new.updated_by := auth.uid();
  return new;
end $$;

-- Title (check 2) is Green only with a qualified lawyer's written opinion on record. Save the opinion first.
create function public.assessment_title_green() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.check_no = 2 and new.rating = 'green' and not exists (
       select 1 from public.assessment_finding_internal i where i.finding_id = new.id
          and char_length(btrim(coalesce(i.specialist_name, ''))) > 0 and char_length(btrim(coalesce(i.opinion_ref, ''))) > 0
          and i.opinion_on is not null) then
    raise exception 'title can be Green only with a lawyer''s written opinion on record (name, reference and date)';
  end if;
  return new;
end $$;
create trigger assessment_title_green before insert or update of rating, check_no on public.assessment_findings
  for each row execute function public.assessment_title_green();
create function public.assessment_title_opinion_kept() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.assessment_findings f where f.id = old.finding_id and f.check_no = 2 and f.rating = 'green')
     and (tg_op = 'DELETE' or char_length(btrim(coalesce(new.specialist_name, ''))) = 0
          or char_length(btrim(coalesce(new.opinion_ref, ''))) = 0 or new.opinion_on is null) then
    raise exception 'change the title colour before removing the lawyer''s opinion';
  end if;
  return coalesce(new, old);
end $$;
create trigger assessment_title_opinion_kept before update or delete on public.assessment_finding_internal
  for each row execute function public.assessment_title_opinion_kept();

-- Snapshot state and approval change only through approve_market_snapshot.
create function public.market_snapshots_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(current_setting('bl.assess_action', true), '') = 'on' or auth.uid() is null then return coalesce(new, old); end if;
  if tg_op = 'INSERT' then
    if new.state <> 'draft' or new.approved_by is not null or new.approved_at is not null then raise exception 'a new snapshot starts as a draft'; end if;
    new.created_by := auth.uid();
    return new;
  end if;
  if old.state <> 'draft' then raise exception 'an approved snapshot cannot be changed; start a new one'; end if;
  if tg_op = 'DELETE' then return old; end if;
  if new.state is distinct from old.state or new.approved_by is distinct from old.approved_by or new.approved_at is distinct from old.approved_at
     or new.created_by is distinct from old.created_by or new.market_area_id is distinct from old.market_area_id then
    raise exception 'use the snapshot actions to change state';
  end if;
  return new;
end $$;
create trigger market_snapshots_guard before insert or update or delete on public.market_snapshots
  for each row execute function public.market_snapshots_guard();
create trigger infra_projects_touch before update on public.infra_projects for each row execute function public.assessment_touch();
create trigger market_snapshots_audit after insert or update on public.market_snapshots
  for each row execute function public.audit_row('id', 'market_area_id', 'as_of', 'state', 'approved_by');
create trigger infra_projects_audit after insert or update or delete on public.infra_projects
  for each row execute function public.audit_row('id', 'name', 'kind', 'status', 'last_checked');

-- ---------- Validation ----------
create or replace function public.assessment_problems(v uuid) returns text[]
language plpgsql stable security definer set search_path = '' as $$
declare
  out text[] := '{}';
  r record;
  stage public.sales_stage;
  ver public.assessment_versions;
  label text;
  stale boolean;
begin
  if not private.is_staff() then raise exception 'not allowed'; end if;
  select * into ver from public.assessment_versions where id = v;
  if not found then raise exception 'no such assessment'; end if;
  select p.sales_stage into stage from public.assessments a join public.projects p on p.id = a.project_id where a.id = ver.assessment_id;
  if char_length(btrim(coalesce(ver.summary, ''))) = 0 then
    out := array_append(out, 'Write the one-line summary of what this review covered.');
  end if;
  for r in select f.*, c.short, c.gate, i.reviewer_name, i.specialist_name, i.specialist_role, i.opinion_ref, i.opinion_on, i.opinion_scope,
                  s.state as snap_state, s.as_of as snap_on
             from public.assessment_findings f join public.assessment_checks c on c.n = f.check_no
             left join public.assessment_finding_internal i on i.finding_id = f.id
             left join public.market_snapshots s on s.id = f.snapshot_id
            where f.version_id = v order by f.check_no, f.position loop
    label := 'Check ' || r.check_no || ' ' || r.short || case when r.scope_kind = 'phase' then '' else ' (' || r.scope_ref || ')' end || ': ';
    if r.rating in ('green', 'yellow', 'red') then
      if char_length(btrim(coalesce(r.buyer_implication, ''))) = 0 then out := array_append(out, (label || 'add what it means for the buyer.')); end if;
      if char_length(btrim(coalesce(r.public_evidence, ''))) = 0 then out := array_append(out, (label || 'add the public evidence wording.')); end if;
      if r.checked_on is null then out := array_append(out, (label || 'add the date checked.')); end if;
    end if;
    -- A narrower row left not yet checked shows the gap publicly, so it says what will close it and who owns that
    if r.rating is null and r.scope_kind <> 'phase'
       and (char_length(btrim(coalesce(r.open_action, ''))) = 0 or char_length(btrim(coalesce(r.action_owner, ''))) = 0) then
      out := array_append(out, (label || 'give it a colour, or say what will close the gap and who owns it.'));
    end if;
    -- Title: receipt of a deed is not a legal clearance
    if r.check_no = 2 and r.rating = 'green' and (r.evidence_status::text <> 'source_document'
       or char_length(btrim(coalesce(r.specialist_name, ''))) = 0 or char_length(btrim(coalesce(r.specialist_role, ''))) = 0
       or char_length(btrim(coalesce(r.opinion_ref, ''))) = 0 or r.opinion_on is null or char_length(btrim(coalesce(r.opinion_scope, ''))) = 0) then
      out := array_append(out, (label || 'only a qualified lawyer''s written opinion (name, role, date, scope and reference) can make title Green.'));
    end if;
    -- Gate checks read from documents need a named reviewer
    if r.gate and r.evidence_status::text = 'source_document' and r.rating in ('green', 'yellow', 'red')
       and char_length(btrim(coalesce(r.reviewer_name, ''))) = 0 then
      out := array_append(out, (label || 'name the reviewer of this document.'));
    end if;
    -- Ready homes: occupancy is recorded per tower or building, never phase-wide
    if r.check_no = 9 and r.scope_kind = 'phase' and stage = 'ready_to_move' then
      if r.rating = 'not_applicable' then
        out := array_append(out, (label || 'a ready home needs its occupancy certificate checked.'));
      elsif r.rating = 'green' and not exists (select 1 from public.assessment_findings x where x.version_id = v and x.check_no = 9 and x.scope_kind <> 'phase') then
        out := array_append(out, (label || 'for a ready home, record the occupancy certificate for each tower or building it covers.'));
      end if;
    end if;
    -- All-in cost: Green only when every mandatory charge has an amount in a dated quote
    if r.check_no = 19 and r.rating = 'green' and exists (
         select 1 from public.assessment_costs k where k.version_id = v and k.kind <> 'optional'
            and (k.amount_inr is null or k.quoted_on is null)
            and (k.scope_kind = 'phase' or r.scope_kind = 'phase' or (k.scope_kind = r.scope_kind and lower(btrim(k.scope_ref)) = lower(btrim(r.scope_ref))))) then
      out := array_append(out, (label || 'a charge without an amount or a quote date cannot be Green.'));
    end if;
    -- Growth checks: the corridor data must be approved and less than six months old
    if r.evidence_status::text = 'market_data' and r.rating in ('green', 'yellow', 'red') then
      stale := r.snap_state is null or r.snap_state not in ('approved', 'superseded') or r.snap_on < (current_date - interval '6 months')::date;
      if stale then out := array_append(out, (label || 'the corridor data is not approved or is more than six months old; refresh it first.')); end if;
    end if;
  end loop;
  if not exists (select 1 from public.assessment_recommendations where version_id = v) then
    out := array_append(out, 'Add at least one recommendation.');
  end if;
  for r in select * from public.assessment_recommendations where version_id = v order by position loop
    if char_length(btrim(coalesce(r.changes_if, ''))) = 0 then out := array_append(out, ('Recommendation "' || left(r.action, 40) || '": say what would change it.')); end if;
    if r.kind in ('proceed_conditions', 'hold_before_paying', 'negotiate') and char_length(btrim(coalesce(r.conditions, ''))) = 0 then
      out := array_append(out, ('Recommendation "' || left(r.action, 40) || '": ' || case r.kind when 'negotiate' then 'name the exact charge or term to ask about.' when 'hold_before_paying' then 'say what must be obtained or resolved to lift the hold.' else 'list the conditions.' end));
    end if;
    if r.kind = 'negotiate' and char_length(btrim(coalesce(r.evidence, ''))) = 0 then
      out := array_append(out, ('Recommendation "' || left(r.action, 40) || '": add the evidence behind the request.'));
    end if;
  end loop;
  return out;
end $$;

-- ---------- Actions ----------
create or replace function public.create_assessment(project text, phase_label text, kind public.property_kind, qa boolean default false) returns uuid
language plpgsql security definer set search_path = '' as $$
declare a uuid; v uuid; stage public.sales_stage;
begin
  if not private.can_edit_assessments() then raise exception 'not allowed'; end if;
  select sales_stage into stage from public.projects where id = project;
  if not found then raise exception 'no such project'; end if;
  perform set_config('bl.assess_action', 'on', true);
  insert into public.assessments (project_id, phase, property_kind, is_qa) values (project, btrim(phase_label), kind, coalesce(qa, false)) returning id into a;
  insert into public.assessment_versions (assessment_id, version_no) values (a, 1) returning id into v;
  -- Checks that do not fit this kind of property or stage start as Not applicable, with the reason; an editor can rate them instead.
  insert into public.assessment_findings (version_id, check_no, position, rating, na_reason)
  select v, c.n, 0, case when r is not null then 'not_applicable'::public.check_rating end, r
    from public.assessment_checks c cross join lateral private.check_na_reason(c.n, kind, stage) r order by c.n;
  perform set_config('bl.assess_action', '', true);
  return v;
end $$;

create or replace function public.start_assessment_revision(assessment uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare src uuid; v uuid; n integer; f record; nf uuid;
begin
  if not private.can_edit_assessments() then raise exception 'not allowed'; end if;
  select id into v from public.assessment_versions where assessment_id = assessment and state in ('draft', 'submitted', 'returned');
  if v is not null then return v; end if;
  select id into src from public.assessment_versions where assessment_id = assessment and state = 'approved';
  if src is null then raise exception 'nothing approved to revise'; end if;
  select max(version_no) + 1 into n from public.assessment_versions where assessment_id = assessment;
  perform set_config('bl.assess_action', 'on', true);
  insert into public.assessment_versions (assessment_id, version_no, summary, based_on)
  select assessment, n, summary, src from public.assessment_versions where id = src returning id into v;
  -- The internal opinion is copied before the rating, so a Green title keeps its lawyer's opinion.
  for f in select * from public.assessment_findings where version_id = src loop
    insert into public.assessment_findings (version_id, check_no, scope_kind, scope_ref, evidence_status, finding, na_reason,
      buyer_implication, public_evidence, checked_on, open_action, action_owner, facts, position, snapshot_id)
    values (v, f.check_no, f.scope_kind, f.scope_ref, f.evidence_status, f.finding, f.na_reason, f.buyer_implication,
      f.public_evidence, f.checked_on, f.open_action, f.action_owner, f.facts, f.position, f.snapshot_id) returning id into nf;
    insert into public.assessment_finding_internal (finding_id, internal_ref, internal_notes, reviewer_name, reviewer_role, reviewed_on,
      specialist_name, specialist_role, opinion_ref, opinion_scope, opinion_on, unresolved_questions, action_assignee, action_due)
    select nf, internal_ref, internal_notes, reviewer_name, reviewer_role, reviewed_on, specialist_name, specialist_role,
      opinion_ref, opinion_scope, opinion_on, unresolved_questions, action_assignee, action_due
      from public.assessment_finding_internal where finding_id = f.id;
    update public.assessment_findings set rating = f.rating where id = nf;
  end loop;
  insert into public.assessment_costs (version_id, scope_kind, scope_ref, label, kind, refundable, amount_inr, payable_at, quoted_on, note, position)
  select v, scope_kind, scope_ref, label, kind, refundable, amount_inr, payable_at, quoted_on, note, position from public.assessment_costs where version_id = src;
  insert into public.assessment_recommendations (version_id, kind, scope_kind, scope_ref, action, reason, conditions, evidence, changes_if, position)
  select v, kind, scope_kind, scope_ref, action, reason, conditions, evidence, changes_if, position from public.assessment_recommendations where version_id = src;
  perform set_config('bl.assess_action', '', true);
  return v;
end $$;

-- A second person approves. The score and Growth outlook are worked out here and stored; nobody types them.
create or replace function public.approve_assessment(v uuid, note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare a uuid; who uuid; p text[];
begin
  if not private.has_role('approver') then raise exception 'not allowed'; end if;
  select assessment_id, submitted_by into a, who from public.assessment_versions where id = v and state = 'submitted';
  if a is null then raise exception 'only a submitted assessment can be approved'; end if;
  if who = auth.uid() then raise exception 'a second person must approve: you submitted this assessment'; end if;
  p := public.assessment_problems(v);
  if cardinality(p) > 0 then raise exception 'not ready: %', array_to_string(p, ' | '); end if;
  perform set_config('bl.assess_action', 'on', true);
  perform private.store_results(v);
  update public.assessment_versions set state = 'superseded' where assessment_id = a and state = 'approved';
  update public.assessment_versions set state = 'approved', approved_by = auth.uid(), approved_at = now(), review_note = left(note, 1500) where id = v;
  perform set_config('bl.assess_action', '', true);
end $$;

-- Brings the corridor's approved market data into a draft's growth checks (26 to 32). Unrated checks get it as evidence;
-- a check rated on older data loses its colour so the editor confirms it again. Returns how many rows changed.
create function public.attach_corridor_data(v uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare snap uuid; k integer;
begin
  if not private.can_edit_assessments() then raise exception 'not allowed'; end if;
  if not private.version_editable(v) then raise exception 'only a draft can change'; end if;
  select s.id into snap from public.assessment_versions av join public.assessments a on a.id = av.assessment_id
    join public.project_markets pm on pm.project_id = a.project_id
    join public.market_snapshots s on s.market_area_id = pm.market_area_id and s.state = 'approved'
   where av.id = v;
  if snap is null then raise exception 'this project has no corridor with approved market data'; end if;
  update public.assessment_findings set
    rating = case when evidence_status::text = 'market_data' and snapshot_id is distinct from snap then null else rating end,
    evidence_status = 'market_data', snapshot_id = snap
   where version_id = v and check_no between 26 and 32 and rating is distinct from 'not_applicable'
     and (rating is null or evidence_status::text = 'market_data') and snapshot_id is distinct from snap;
  get diagnostics k = row_count;
  return k;
end $$;

create function public.approve_market_snapshot(s uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare area text; who uuid;
begin
  if not private.has_role('approver') then raise exception 'not allowed'; end if;
  select market_area_id, created_by into area, who from public.market_snapshots where id = s and state = 'draft';
  if area is null then raise exception 'only a draft snapshot can be approved'; end if;
  if who = auth.uid() then raise exception 'a second person must approve: you prepared this snapshot'; end if;
  if jsonb_array_length((select sources from public.market_snapshots where id = s)) = 0 then raise exception 'name at least one source'; end if;
  if (select as_of from public.market_snapshots where id = s) > current_date then raise exception 'the data date cannot be in the future'; end if;
  perform set_config('bl.assess_action', 'on', true);
  update public.market_snapshots set state = 'superseded' where market_area_id = area and state = 'approved';
  update public.market_snapshots set state = 'approved', approved_by = auth.uid(), approved_at = now() where id = s;
  perform set_config('bl.assess_action', '', true);
end $$;

-- ---------- Row-level security for the new tables ----------
-- For read rules that visitors also run: staff test without visitors needing rights on is_staff.
create function private.staff_reader() returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and private.is_staff();
$$;
revoke all on function private.staff_reader() from public;
grant execute on function private.staff_reader() to anon, authenticated;

alter table public.assessment_checks enable row level security;
alter table public.market_areas enable row level security;
alter table public.project_markets enable row level security;
alter table public.market_snapshots enable row level security;
alter table public.infra_projects enable row level security;
alter table public.infra_areas enable row level security;
alter table public.project_infra enable row level security;

create policy checks_read on public.assessment_checks for select to anon, authenticated using (true);
create policy checks_admin on public.assessment_checks for all to authenticated
  using (private.has_role('admin')) with check (private.has_role('admin'));
create policy areas_read on public.market_areas for select to anon, authenticated using (not is_qa or private.staff_reader());
create policy areas_write on public.market_areas for all to authenticated
  using (private.can_edit_assessments()) with check (private.can_edit_assessments());
-- A project's corridor and nearby infrastructure follow the project's own visibility.
create policy project_markets_read on public.project_markets for select to anon, authenticated
  using (exists (select 1 from public.projects p where p.id = project_id));
create policy project_markets_write on public.project_markets for all to authenticated
  using (private.can_edit_assessments()) with check (private.can_edit_assessments());
create policy snapshots_read on public.market_snapshots for select to anon, authenticated
  using (private.staff_reader() or (state = 'approved' and exists (select 1 from public.market_areas m where m.id = market_area_id and not m.is_qa)));
create policy snapshots_write on public.market_snapshots for all to authenticated
  using (private.can_edit_assessments()) with check (private.can_edit_assessments());
create policy infra_read on public.infra_projects for select to anon, authenticated using (not is_qa or private.staff_reader());
create policy infra_write on public.infra_projects for all to authenticated
  using (private.can_edit_assessments()) with check (private.can_edit_assessments());
create policy infra_areas_read on public.infra_areas for select to anon, authenticated
  using (exists (select 1 from public.infra_projects i where i.id = infra_id));
create policy infra_areas_write on public.infra_areas for all to authenticated
  using (private.can_edit_assessments()) with check (private.can_edit_assessments());
create policy project_infra_read on public.project_infra for select to anon, authenticated
  using (exists (select 1 from public.projects p where p.id = project_id) and exists (select 1 from public.infra_projects i where i.id = infra_id));
create policy project_infra_write on public.project_infra for all to authenticated
  using (private.can_edit_assessments()) with check (private.can_edit_assessments());

revoke all on public.assessment_checks, public.market_areas, public.project_markets, public.market_snapshots,
  public.infra_projects, public.infra_areas, public.project_infra from anon, authenticated;
grant select on public.assessment_checks, public.market_areas, public.project_markets, public.market_snapshots,
  public.infra_projects, public.infra_areas, public.project_infra to anon, authenticated;
grant update (green, yellow, red, what) on public.assessment_checks to authenticated;
grant insert, update, delete on public.market_areas, public.project_markets, public.infra_projects, public.infra_areas, public.project_infra to authenticated;
grant insert, delete on public.market_snapshots to authenticated;
grant update (as_of, price_level, price_change_3y_pct, price_change_5y_pct, city_price_change_5y_pct, rate_low_inr_sqft, rate_high_inr_sqft,
  rent_low_inr, rent_high_inr, rent_note, unsold_units, months_to_sell, city_months_to_sell, launches_12m, resales_12m, summary, sources)
  on public.market_snapshots to authenticated;
-- The old finding column is read-only now; editors set the colour and the corridor snapshot.
revoke update (finding) on public.assessment_findings from authenticated;
grant update (rating, snapshot_id) on public.assessment_findings to authenticated;

revoke all on function private.check_na_reason(smallint, public.property_kind, public.sales_stage),
  private.effective_ratings(uuid, public.scope_kind, text, date), private.version_result(uuid, public.scope_kind, text, date),
  private.store_results(uuid) from public, anon, authenticated;
revoke all on function public.assessment_result(uuid, public.scope_kind, text), public.attach_corridor_data(uuid),
  public.approve_market_snapshot(uuid), public.assessment_title_green(), public.assessment_title_opinion_kept(),
  public.market_snapshots_guard() from public, anon;
grant execute on function public.assessment_result(uuid, public.scope_kind, text), public.attach_corridor_data(uuid),
  public.approve_market_snapshot(uuid) to authenticated;
revoke all on function private.score_band(integer), private.growth_band(integer) from public, anon, authenticated;
