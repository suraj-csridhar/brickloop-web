-- Test fixture for the 29 Dec 2026 Super Admin delete. Not a migration: never apply this file to Supabase.
-- A stand-in for Supabase auth and storage, plus the live definitions the delete touches, copied from the Brickloop
-- project on 29 Dec 2026 (columns and keys from pg_catalog, foreign keys from pg_constraint, the guard and audit
-- functions from pg_get_functiondef, triggers from pg_get_triggerdef). Columns no delete reads are left out of
-- projects, market_snapshots and assessment_versions; every foreign key and every trigger that fires on a delete is kept.
create extension if not exists pgcrypto;
create schema if not exists auth;
create schema if not exists private;
create schema if not exists storage;
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role; end if;
end $$;
grant usage on schema auth, private, public, storage to anon, authenticated;
create table auth.users (id uuid primary key default gen_random_uuid(), email text, created_at timestamptz not null default now());
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant execute on function auth.uid() to anon, authenticated;
-- Storage: the database may read the file list but never delete from it (as in Supabase since 2025)
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text not null, name text not null, unique (bucket_id, name));
create function storage.protect_delete() returns trigger language plpgsql as $$
begin raise exception 'Direct deletion from storage tables is not allowed. Use the Storage API instead.'; end $$;
create trigger protect_objects_delete before delete on storage.objects for each statement execute function storage.protect_delete();
set search_path to public;
create type public.app_role as enum ('member','partner','advisor','listings_editor','approver','admin');
create type public.assessment_state as enum ('draft','submitted','returned','approved','superseded');
create type public.basis_kind as enum ('observed','estimated','stated_by_buyer','document','awaiting');
create type public.brief_kind as enum ('general_enquiry','second_opinion','requirements','hni_bulk','landowner','developer_mandate','broker_referral','commercial_owner','tenant_requirement','virtual_tour','interior_advisory');
create type public.brief_status as enum ('received','in_review','needs_info','matched','closed','withdrawn');
create type public.buyer_check as enum ('budget','commute','space','unit','timing');
create type public.change_state as enum ('submitted','approved','rejected');
create type public.check_applies as enum ('yes','no','rarely','ready','building');
create type public.check_rating as enum ('green','yellow','red','not_applicable');
create type public.consent_purpose as enum ('contact_phone','contact_whatsapp','contact_email','share_with_developer','updates');
create type public.contact_channel as enum ('phone','whatsapp','email');
create type public.cost_kind as enum ('base_price','mandatory_charge','tax','parking','refundable_deposit','maintenance_advance','optional');
create type public.eoi_status as enum ('registered','sent_to_developer','verified','receipt_confirmed','readiness_call_done','launch_day','closed','not_interested','withdrawn');
create type public.evidence_status as enum ('source_document','observed_on_site','stated_by_seller','estimated','awaiting','market_data');
create type public.finding_kind as enum ('acceptable','trade_off','requires_resolution','not_applicable');
create type public.infra_kind as enum ('metro','suburban_rail','road','business_park','other');
create type public.infra_status as enum ('operating','under_construction','sanctioned','proposed','announced');
create type public.listing_state as enum ('draft','in_review','published','delisted');
create type public.media_kind as enum ('photo','brochure','render','floor_plan','brickloop_render');
create type public.opinion_state as enum ('draft','submitted','returned','shared','withdrawn');
create type public.outbox_state as enum ('held','pending','sending','delivered','failed','uncertain','duplicate');
create type public.property_kind as enum ('apartment','villa','plot');
create type public.recommendation_kind as enum ('shortlist_visit','proceed_conditions','negotiate','hold_before_paying','remove_from_shortlist');
create type public.sales_stage as enum ('pre_launch','new_launch','under_construction','ready_to_move');
create type public.scope_kind as enum ('phase','tower','building','plot','unit');
create type public.snapshot_state as enum ('draft','approved','superseded');
create table public.assessment_checks (n smallint not null, area_no smallint not null, area text not null, title text not null, short text not null, what text not null, apartment check_applies not null, villa check_applies not null, plot check_applies not null, plot_note text, gate boolean default false not null, weight smallint, feeds text not null, green text not null, yellow text not null, red text not null, PRIMARY KEY (n));
create table public.assessment_costs (id uuid default gen_random_uuid() not null, version_id uuid not null, scope_kind scope_kind default 'phase'::scope_kind not null, scope_ref text, label text not null, kind cost_kind not null, refundable boolean default false not null, amount_inr bigint, payable_at text, quoted_on date, note text, "position" integer default 0 not null, PRIMARY KEY (id));
create table public.assessment_finding_internal (finding_id uuid not null, internal_ref text, internal_notes text, reviewer_name text, reviewer_role text, reviewed_on date, specialist_name text, specialist_role text, opinion_ref text, opinion_scope text, opinion_on date, unresolved_questions text, action_assignee uuid, action_due date, updated_by uuid default auth.uid(), updated_at timestamp with time zone default now() not null, PRIMARY KEY (finding_id));
create table public.assessment_findings (id uuid default gen_random_uuid() not null, version_id uuid not null, check_no smallint not null, scope_kind scope_kind default 'phase'::scope_kind not null, scope_ref text, evidence_status evidence_status default 'awaiting'::evidence_status not null, finding finding_kind, na_reason text, buyer_implication text, public_evidence text, checked_on date, open_action text, action_owner text, facts jsonb default '{}'::jsonb not null, "position" integer default 0 not null, updated_by uuid default auth.uid(), updated_at timestamp with time zone default now() not null, rating check_rating, snapshot_id uuid, PRIMARY KEY (id));
create table public.assessment_recommendations (id uuid default gen_random_uuid() not null, version_id uuid not null, kind recommendation_kind not null, scope_kind scope_kind default 'phase'::scope_kind not null, scope_ref text, action text not null, reason text not null, conditions text, evidence text, changes_if text, "position" integer default 0 not null, PRIMARY KEY (id));
create table public.assessment_versions (id uuid default gen_random_uuid() not null, assessment_id uuid not null, version_no integer not null, state assessment_state default 'draft'::assessment_state not null, summary text, based_on uuid, created_by uuid default auth.uid(), created_at timestamp with time zone default now() not null, updated_at timestamp with time zone default now() not null, submitted_by uuid, submitted_at timestamp with time zone, approved_by uuid, approved_at timestamp with time zone, review_note text, score smallint, UNIQUE (assessment_id, version_no), PRIMARY KEY (id));
create table public.assessments (id uuid default gen_random_uuid() not null, project_id text not null, phase text not null, property_kind property_kind not null, is_qa boolean default false not null, created_by uuid default auth.uid(), created_at timestamp with time zone default now() not null, PRIMARY KEY (id), UNIQUE (project_id, phase));
create table public.audit_log (id bigint generated always as identity not null, at timestamp with time zone default now() not null, actor uuid, action text not null, table_name text not null, row_id text, before jsonb, after jsonb, PRIMARY KEY (id));
create table public.briefs (id uuid default gen_random_uuid() not null, ref text default ('BL-'::text || upper(substr(replace((gen_random_uuid())::text, '-'::text, ''::text), 1, 8))) not null, user_id uuid default auth.uid(), kind brief_kind not null, project_id text, payload jsonb default '{}'::jsonb not null, contact_channel contact_channel not null, contact_time text, source text default 'website'::text not null, status brief_status default 'received'::brief_status not null, assigned_advisor uuid, confidential boolean default true not null, created_at timestamp with time zone default now() not null, updated_at timestamp with time zone default now() not null, contact_name text, contact_phone text, consent_wording text, consent_version text, PRIMARY KEY (id), UNIQUE (ref));
create table public.builders (id uuid default gen_random_uuid() not null, name text not null, name_key text, created_by uuid default auth.uid(), created_at timestamp with time zone default now() not null, updated_by uuid, updated_at timestamp with time zone default now() not null, PRIMARY KEY (id));
create table public.client_stories (id uuid default gen_random_uuid() not null, byline text not null, quote text not null, dilemma text default ''::text not null, advice text default ''::text not null, outcome text default ''::text not null, permission boolean default false not null, state text default 'draft'::text not null, "position" integer default 1 not null, edited_by uuid default auth.uid() not null, approved_by uuid, updated_at timestamp with time zone default now() not null, photo_path text, service text, project_id text, given_on date, featured boolean default false not null, consent_note text default ''::text not null, consent_by uuid, consent_at timestamp with time zone, review_note text, PRIMARY KEY (id));
create table public.consents (id bigint generated always as identity not null, user_id uuid default auth.uid() not null, purpose consent_purpose not null, granted boolean not null, wording text not null, wording_version text not null, created_at timestamp with time zone default now() not null, PRIMARY KEY (id));
create table public.enquiry_events (id bigint generated always as identity not null, brief_id uuid, eoi_id uuid, actor uuid default auth.uid(), kind text not null, detail text, visible_to_client boolean default false not null, at timestamp with time zone default now() not null, PRIMARY KEY (id));
create table public.eois (id uuid default gen_random_uuid() not null, ref text default ('EOI-'::text || upper(substr(replace((gen_random_uuid())::text, '-'::text, ''::text), 1, 8))) not null, user_id uuid default auth.uid() not null, project_id text not null, eoi_type text not null, contact_channel contact_channel not null, status eoi_status default 'registered'::eoi_status not null, developer_receipt text default 'not_sent'::text not null, assigned_advisor uuid, withdrawn_at timestamp with time zone, created_at timestamp with time zone default now() not null, updated_at timestamp with time zone default now() not null, PRIMARY KEY (id), UNIQUE (ref));
create table public.infra_areas (infra_id uuid not null, market_area_id text not null, PRIMARY KEY (infra_id, market_area_id));
create table public.infra_projects (id uuid default gen_random_uuid() not null, name text not null, kind infra_kind not null, status infra_status not null, official_source text not null, source_url text, target text, last_checked date not null, note text, is_qa boolean default false not null, updated_by uuid default auth.uid(), updated_at timestamp with time zone default now() not null, PRIMARY KEY (id));
create table public.listing_media (id uuid default gen_random_uuid() not null, project_id text not null, kind media_kind not null, path text not null, thumb_path text, caption text, file_name text, bytes integer, width integer, height integer, "position" integer default 0 not null, created_by uuid default auth.uid(), created_at timestamp with time zone default now() not null, updated_at timestamp with time zone default now() not null, review_state text default 'pending'::text not null, reviewed_by uuid, reviewed_at timestamp with time zone, review_note text, PRIMARY KEY (id));
create table public.market_areas (id text not null, name text not null, localities text[] default '{}'::text[] not null, note text, is_qa boolean default false not null, created_at timestamp with time zone default now() not null, UNIQUE (name), PRIMARY KEY (id));
create table public.market_snapshots (id uuid default gen_random_uuid() not null, market_area_id text not null, as_of date not null, state snapshot_state default 'draft'::snapshot_state not null, summary text, sources jsonb default '[]'::jsonb not null, created_by uuid default auth.uid(), created_at timestamp with time zone default now() not null, approved_by uuid, approved_at timestamp with time zone, PRIMARY KEY (id));
create table public.outbox (id bigint generated always as identity not null, topic text default 'crm.lead'::text not null, source_table text not null, source_id uuid not null, idempotency_key text not null, payload jsonb not null, state outbox_state default 'held'::outbox_state not null, duplicate_of bigint, attempts integer default 0 not null, next_attempt_at timestamp with time zone default now() not null, last_error text, delivered_at timestamp with time zone, created_at timestamp with time zone default now() not null, updated_at timestamp with time zone default now() not null, crm_lead_id text, last_attempt_at timestamp with time zone, enquiry_ref text, reconciled_by uuid, reconciled_at timestamp with time zone, UNIQUE (idempotency_key), PRIMARY KEY (id));
create table public.pending_roles (email text not null, role app_role not null, added_by uuid default auth.uid(), added_at timestamp with time zone default now() not null, PRIMARY KEY (email, role));
create table public.profiles (id uuid not null, full_name text, phone text, created_at timestamp with time zone default now() not null, updated_at timestamp with time zone default now() not null, PRIMARY KEY (id));
create table public.project_changes (id uuid default gen_random_uuid() not null, project_id text not null, proposed jsonb not null, reason text, state change_state default 'submitted'::change_state not null, submitted_by uuid default auth.uid() not null, submitted_at timestamp with time zone default now() not null, reviewed_by uuid, reviewed_at timestamp with time zone, review_note text, PRIMARY KEY (id));
create table public.project_infra (project_id text not null, infra_id uuid not null, distance_km numeric(5,1), note text, PRIMARY KEY (project_id, infra_id));
create table public.project_markets (project_id text not null, market_area_id text not null, PRIMARY KEY (project_id));
create table public.projects (id text not null, name text not null, developer text not null default 'Dev', locality text not null default 'Hebbal', micro_market text not null default 'North', home_type text not null default 'apartment', is_sample boolean default false not null, listing_state listing_state default 'draft'::listing_state not null, featured boolean default false not null, builder_id uuid, created_by uuid default auth.uid(), updated_at timestamp with time zone default now() not null, PRIMARY KEY (id));
create table public.second_opinion_checks (id uuid default gen_random_uuid() not null, home_id uuid not null, check_key buyer_check not null, basis basis_kind default 'awaiting'::basis_kind not null, finding finding_kind, output text, implication text, next_action text, UNIQUE (home_id, check_key), PRIMARY KEY (id));
create table public.second_opinion_homes (id uuid default gen_random_uuid() not null, opinion_id uuid not null, project_id text not null, assessment_id uuid, assessment_version_id uuid, unit_ref text, scope_kind scope_kind default 'phase'::scope_kind not null, scope_ref text, "position" smallint default 1 not null, decisive_tradeoff text, next_verification text, PRIMARY KEY (id));
create table public.second_opinion_recs (id uuid default gen_random_uuid() not null, home_id uuid not null, kind recommendation_kind not null, action text not null, reason text not null, conditions text, evidence text, changes_if text, "position" integer default 0 not null, PRIMARY KEY (id));
create table public.second_opinions (id uuid default gen_random_uuid() not null, brief_id uuid not null, state opinion_state default 'draft'::opinion_state not null, inputs jsonb default '{}'::jsonb not null, summary text, decisive_tradeoffs text, created_by uuid default auth.uid(), created_at timestamp with time zone default now() not null, updated_at timestamp with time zone default now() not null, submitted_at timestamp with time zone, shared_by uuid, shared_at timestamp with time zone, review_note text, PRIMARY KEY (id));
create table public.settings (key text not null, value jsonb not null, updated_by uuid, updated_at timestamp with time zone default now() not null, PRIMARY KEY (key));
create table public.shortlist_items (user_id uuid default auth.uid() not null, project_id text not null, note text, created_at timestamp with time zone default now() not null, PRIMARY KEY (user_id, project_id));
create table public.user_deactivations (user_id uuid not null, reason text not null, deactivated_by uuid default auth.uid(), deactivated_at timestamp with time zone default now() not null, PRIMARY KEY (user_id));
create table public.user_roles (user_id uuid not null, role app_role not null, granted_by uuid, granted_at timestamp with time zone default now() not null, PRIMARY KEY (user_id, role));
alter table public.profiles add foreign key (id) references auth.users(id) on delete cascade;
alter table public.user_roles add foreign key (granted_by) references auth.users(id);
alter table public.user_roles add foreign key (user_id) references auth.users(id) on delete cascade;
alter table public.shortlist_items add foreign key (user_id) references auth.users(id) on delete cascade;
alter table public.briefs add foreign key (user_id) references auth.users(id) on delete cascade;
alter table public.briefs add foreign key (assigned_advisor) references auth.users(id);
alter table public.eois add foreign key (user_id) references auth.users(id) on delete cascade;
alter table public.eois add foreign key (assigned_advisor) references auth.users(id);
alter table public.consents add foreign key (user_id) references auth.users(id) on delete cascade;
alter table public.outbox add foreign key (reconciled_by) references auth.users(id) on delete set null;
alter table public.listing_media add foreign key (created_by) references auth.users(id) on delete set null;
alter table public.listing_media add foreign key (reviewed_by) references auth.users(id) on delete set null;
alter table public.pending_roles add foreign key (added_by) references auth.users(id) on delete set null;
alter table public.assessments add foreign key (created_by) references auth.users(id) on delete set null;
alter table public.assessment_versions add foreign key (submitted_by) references auth.users(id) on delete set null;
alter table public.assessment_versions add foreign key (created_by) references auth.users(id) on delete set null;
alter table public.assessment_versions add foreign key (approved_by) references auth.users(id) on delete set null;
alter table public.assessment_findings add foreign key (updated_by) references auth.users(id) on delete set null;
alter table public.assessment_finding_internal add foreign key (action_assignee) references auth.users(id) on delete set null;
alter table public.assessment_finding_internal add foreign key (updated_by) references auth.users(id) on delete set null;
alter table public.second_opinions add foreign key (created_by) references auth.users(id) on delete set null;
alter table public.second_opinions add foreign key (shared_by) references auth.users(id) on delete set null;
alter table public.user_deactivations add foreign key (deactivated_by) references auth.users(id) on delete set null;
alter table public.user_deactivations add foreign key (user_id) references auth.users(id) on delete cascade;
alter table public.market_snapshots add foreign key (created_by) references auth.users(id) on delete set null;
alter table public.market_snapshots add foreign key (approved_by) references auth.users(id) on delete set null;
alter table public.infra_projects add foreign key (updated_by) references auth.users(id) on delete set null;
alter table public.project_changes add foreign key (project_id) references projects(id) on delete cascade;
alter table public.shortlist_items add foreign key (project_id) references projects(id) on delete cascade;
alter table public.briefs add foreign key (project_id) references projects(id);
alter table public.eois add foreign key (project_id) references projects(id);
alter table public.listing_media add foreign key (project_id) references projects(id) on update cascade on delete cascade;
alter table public.assessments add foreign key (project_id) references projects(id) on delete cascade;
alter table public.second_opinion_homes add foreign key (project_id) references projects(id) on delete restrict;
alter table public.client_stories add foreign key (project_id) references projects(id) on delete set null;
alter table public.project_markets add foreign key (project_id) references projects(id) on delete cascade;
alter table public.project_infra add foreign key (project_id) references projects(id) on delete cascade;
alter table public.enquiry_events add foreign key (brief_id) references briefs(id) on delete cascade;
alter table public.second_opinions add foreign key (brief_id) references briefs(id) on delete cascade;
alter table public.enquiry_events add foreign key (eoi_id) references eois(id) on delete cascade;
alter table public.outbox add foreign key (duplicate_of) references outbox(id);
alter table public.assessment_versions add foreign key (assessment_id) references assessments(id) on delete cascade;
alter table public.second_opinion_homes add foreign key (assessment_id) references assessments(id) on delete set null;
alter table public.assessment_versions add foreign key (based_on) references assessment_versions(id) on delete set null;
alter table public.assessment_findings add foreign key (version_id) references assessment_versions(id) on delete cascade;
alter table public.assessment_costs add foreign key (version_id) references assessment_versions(id) on delete cascade;
alter table public.assessment_recommendations add foreign key (version_id) references assessment_versions(id) on delete cascade;
alter table public.second_opinion_homes add foreign key (assessment_version_id) references assessment_versions(id) on delete set null;
alter table public.assessment_finding_internal add foreign key (finding_id) references assessment_findings(id) on delete cascade;
alter table public.second_opinion_homes add foreign key (opinion_id) references second_opinions(id) on delete cascade;
alter table public.second_opinion_checks add foreign key (home_id) references second_opinion_homes(id) on delete cascade;
alter table public.second_opinion_recs add foreign key (home_id) references second_opinion_homes(id) on delete cascade;
alter table public.assessment_findings add foreign key (check_no) references assessment_checks(n);
alter table public.project_markets add foreign key (market_area_id) references market_areas(id) on delete restrict;
alter table public.market_snapshots add foreign key (market_area_id) references market_areas(id) on delete cascade;
alter table public.infra_areas add foreign key (market_area_id) references market_areas(id) on delete cascade;
alter table public.assessment_findings add foreign key (snapshot_id) references market_snapshots(id) on delete restrict;
alter table public.infra_areas add foreign key (infra_id) references infra_projects(id) on delete cascade;
alter table public.project_infra add foreign key (infra_id) references infra_projects(id) on delete cascade;
alter table public.projects add foreign key (builder_id) references builders(id) on delete restrict;

-- Live role functions (19 Dec 2026, BL-017 / role merge)
create function private.is_active(uid uuid) returns boolean language sql stable security definer set search_path to '' as $$
  select uid is not null and not exists (select 1 from public.user_deactivations d where d.user_id = uid); $$;
create function private.has_role(r app_role) returns boolean language sql stable security definer set search_path to '' as $$
  select exists (select 1 from public.user_roles where user_id = auth.uid()
       and (role = 'admin' or (role = r and r <> 'approver') or (r in ('advisor', 'listings_editor') and role in ('advisor', 'listings_editor'))))
     and private.is_active(auth.uid()); $$;

-- Live trigger functions, verbatim
CREATE OR REPLACE FUNCTION public.audit_row()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
declare
  b jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  a jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end;
  keep text[];
begin
  if tg_nargs > 0 then
    keep := tg_argv;
    b := (select jsonb_object_agg(k, v) from jsonb_each(b) as e(k, v) where k = any (keep));
    a := (select jsonb_object_agg(k, v) from jsonb_each(a) as e(k, v) where k = any (keep));
  end if;
  if tg_op = 'UPDATE' and b is not distinct from a then
    return new;
  end if;
  insert into public.audit_log (actor, action, table_name, row_id, before, after)
  values (auth.uid(), lower(tg_op), tg_table_name,
          coalesce(a ->> 'id', b ->> 'id', a ->> 'user_id', b ->> 'user_id'), b, a);
  return coalesce(new, old);
end $function$;

CREATE OR REPLACE FUNCTION public.assessment_findings_guard()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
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
end $function$;

CREATE OR REPLACE FUNCTION public.assessment_title_opinion_kept()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
begin
  if exists (select 1 from public.assessment_findings f where f.id = old.finding_id and f.check_no = 2 and f.rating = 'green')
     and (tg_op = 'DELETE' or char_length(btrim(coalesce(new.specialist_name, ''))) = 0
          or char_length(btrim(coalesce(new.opinion_ref, ''))) = 0 or new.opinion_on is null) then
    raise exception 'change the title colour before removing the lawyer''s opinion';
  end if;
  return coalesce(new, old);
end $function$;

CREATE OR REPLACE FUNCTION public.market_snapshots_guard()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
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
end $function$;

CREATE OR REPLACE FUNCTION public.listing_media_guard()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
declare
  boss constant boolean := private.has_role('admin');
begin
  if tg_op = 'INSERT' then
    if new.kind::text <> 'brochure'
       and (select count(*) from public.listing_media
             where project_id = new.project_id and kind::text <> 'brochure') >= 60 then
      raise exception 'a listing can have at most 60 photos, renders and floor plans';
    end if;
    new.created_by := coalesce(auth.uid(), new.created_by);
    new.created_at := now();
    if boss then
      new.review_state := 'approved'; new.reviewed_by := auth.uid(); new.reviewed_at := now();
    else
      new.review_state := 'pending'; new.reviewed_by := null; new.reviewed_at := null;
    end if;
    new.review_note := null;
  else
    if new.project_id is distinct from old.project_id then
      raise exception 'media cannot move to another listing';
    end if;
    if (new.kind::text = 'brochure') <> (old.kind::text = 'brochure') then
      raise exception 'a brochure cannot become an image, or an image a brochure';
    end if;
    new.created_by := old.created_by;
    new.created_at := old.created_at;
    if (new.review_state, new.reviewed_by, new.reviewed_at, new.review_note)
       is distinct from (old.review_state, old.reviewed_by, old.reviewed_at, old.review_note) then
      if not boss then raise exception 'only a Super Admin can approve or reject media'; end if;
      new.reviewed_by := auth.uid();
      new.reviewed_at := now();
    end if;
    if (new.kind, new.path, new.thumb_path, new.caption, new.file_name)
       is distinct from (old.kind, old.path, old.thumb_path, old.caption, old.file_name) then
      if boss then
        new.review_state := 'approved'; new.reviewed_by := auth.uid(); new.reviewed_at := now();
      else
        new.review_state := 'pending'; new.reviewed_by := null; new.reviewed_at := null;
      end if;
      new.review_note := null;
    end if;
  end if;
  new.updated_at := now();
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.assessment_touch() RETURNS trigger LANGUAGE plpgsql SET search_path TO ''
AS $function$ begin new.updated_at := now(); return new; end $function$;

CREATE OR REPLACE FUNCTION public.assessment_versions_guard()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
begin
  if coalesce(current_setting('bl.assess_action', true), '') = 'on' or auth.uid() is null then
    return new;
  end if;
  if new.state is distinct from old.state or new.approved_by is distinct from old.approved_by
     or new.approved_at is distinct from old.approved_at or new.submitted_by is distinct from old.submitted_by
     or new.submitted_at is distinct from old.submitted_at or new.version_no is distinct from old.version_no
     or new.assessment_id is distinct from old.assessment_id or new.based_on is distinct from old.based_on
     or new.created_by is distinct from old.created_by or new.review_note is distinct from old.review_note then
    raise exception 'use the assessment actions to change state';
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.second_opinions_guard()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
begin
  if coalesce(current_setting('bl.assess_action', true), '') = 'on' or auth.uid() is null then
    return new;
  end if;
  if new.state is distinct from old.state or new.brief_id is distinct from old.brief_id
     or new.shared_by is distinct from old.shared_by or new.shared_at is distinct from old.shared_at
     or new.submitted_at is distinct from old.submitted_at or new.created_by is distinct from old.created_by
     or new.review_note is distinct from old.review_note then
    raise exception 'use the second opinion actions to change state';
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.second_opinion_homes_pin()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
begin
  if new.assessment_id is not null and not exists (select 1 from public.assessments where id = new.assessment_id and project_id = new.project_id) then
    raise exception 'that assessment belongs to another project';
  end if;
  if new.assessment_id is null then
    if (select count(*) from public.assessments a where a.project_id = new.project_id) = 1 then
      select a.id into new.assessment_id from public.assessments a where a.project_id = new.project_id;
    end if;
  end if;
  if tg_op = 'INSERT' or new.assessment_id is distinct from old.assessment_id or new.assessment_version_id is distinct from old.assessment_version_id then
    new.assessment_version_id := (select av.id from public.assessment_versions av where av.assessment_id = new.assessment_id and av.state = 'approved');
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION private.guard_client_story()
 RETURNS trigger LANGUAGE plpgsql SET search_path TO ''
AS $function$
declare
  actor uuid := auth.uid();
  boss boolean;
  content_changed boolean;
  wording_changed boolean;
  note text;
begin
  if actor is null then raise exception 'Sign in to edit'; end if;
  boss := private.has_role('admin');
  new.updated_at := clock_timestamp();
  if new.given_on > (now() at time zone 'Asia/Kolkata')::date then
    raise exception 'The testimonial date cannot be in the future';
  end if;
  if tg_op = 'INSERT' then
    if new.state <> 'draft' then raise exception 'Save a draft first'; end if;
    if new.featured and not boss then raise exception 'Only a Super Admin can feature a testimonial'; end if;
    if new.permission and btrim(new.consent_note) = '' then raise exception 'Note how and when the client gave consent'; end if;
    new.edited_by := actor;
    new.approved_by := null;
    new.review_note := null;
    new.consent_by := case when new.permission then actor end;
    new.consent_at := case when new.permission then clock_timestamp() end;
    return new;
  end if;
  new.id := old.id;
  new.edited_by := old.edited_by;
  new.approved_by := old.approved_by;
  new.consent_by := old.consent_by;
  new.consent_at := old.consent_at;
  note := left(nullif(btrim(coalesce(new.review_note, '')), ''), 500);
  new.review_note := old.review_note;
  content_changed := (new.byline, new.quote, new.dilemma, new.advice, new.outcome, new.photo_path, new.service,
                      new.project_id, new.given_on, new.consent_note)
    is distinct from (old.byline, old.quote, old.dilemma, old.advice, old.outcome, old.photo_path, old.service,
                      old.project_id, old.given_on, old.consent_note);
  wording_changed := (new.byline, new.quote, new.dilemma, new.advice, new.outcome)
      is distinct from (old.byline, old.quote, old.dilemma, old.advice, old.outcome)
    or (new.photo_path is not null and new.photo_path is distinct from old.photo_path);
  if new.featured is distinct from old.featured and not boss then
    raise exception 'Only a Super Admin can feature a testimonial';
  end if;
  if old.permission and not new.permission and (old.state <> 'draft' or new.state = 'archived') then
    if content_changed then raise exception 'Withdraw consent on its own'; end if;
    new.state := 'archived'; new.featured := false; new.photo_path := null; new.approved_by := null; new.consent_by := null; new.consent_at := null;
    return new;
  end if;
  if new.state = old.state then
    if old.state = 'draft' then
      if new.permission and btrim(new.consent_note) = '' then raise exception 'Note how and when the client gave consent'; end if;
      if old.permission and new.permission and wording_changed and new.consent_note is not distinct from old.consent_note then
        raise exception 'The wording, name or photograph changed. Note how and when the client agreed to the new version';
      end if;
      if content_changed or new.position is distinct from old.position or new.permission is distinct from old.permission then
        new.edited_by := actor;
      end if;
      if new.permission and (not old.permission or content_changed) then
        new.consent_by := actor; new.consent_at := clock_timestamp();
      elsif not new.permission then
        new.consent_by := null; new.consent_at := null;
      end if;
      return new;
    end if;
    if content_changed or new.permission is distinct from old.permission then
      raise exception '%', case old.state when 'archived' then 'Restore to draft before editing'
                                         else 'Unpublish or return to draft before editing' end;
    end if;
    if new.position is distinct from old.position and not (old.state = 'published' and boss) then
      raise exception 'Only a Super Admin can reorder a published testimonial';
    end if;
    return new;
  end if;
  if content_changed or new.permission is distinct from old.permission or new.position is distinct from old.position then
    raise exception 'Change the state on its own';
  end if;
  if new.state = 'archived' then
    new.featured := false; new.approved_by := null; new.review_note := note;
  elsif new.state = 'draft' then
    new.approved_by := null;
    if old.state = 'review' and note is null and actor is distinct from old.edited_by then
      raise exception 'Say what needs correcting before returning this testimonial';
    end if;
    new.review_note := note;
  elsif new.state = 'review' then
    if old.state <> 'draft' then raise exception 'Submit a saved draft'; end if;
    if not new.permission then raise exception 'Permission required'; end if;
    if new.service is null or new.given_on is null then raise exception 'Add the service and the testimonial date first'; end if;
    new.review_note := null;
  elsif new.state = 'published' then
    if old.state <> 'review' or actor = old.edited_by or not boss then
      raise exception 'A different approver must publish a submitted story';
    end if;
    new.approved_by := actor; new.review_note := null;
  end if;
  return new;
end;
$function$;

-- Live triggers that fire on these deletes and on the updates the foreign keys make
CREATE TRIGGER projects_audit AFTER INSERT OR DELETE OR UPDATE ON public.projects FOR EACH ROW EXECUTE FUNCTION audit_row();
CREATE TRIGGER listing_media_audit AFTER INSERT OR DELETE OR UPDATE ON public.listing_media FOR EACH ROW EXECUTE FUNCTION audit_row();
CREATE TRIGGER listing_media_guard BEFORE INSERT OR UPDATE ON public.listing_media FOR EACH ROW EXECUTE FUNCTION listing_media_guard();
CREATE TRIGGER user_roles_audit AFTER INSERT OR DELETE ON public.user_roles FOR EACH ROW EXECUTE FUNCTION audit_row();
CREATE TRIGGER pending_roles_audit AFTER INSERT OR DELETE ON public.pending_roles FOR EACH ROW EXECUTE FUNCTION audit_row();
CREATE TRIGGER briefs_audit AFTER INSERT OR UPDATE ON public.briefs FOR EACH ROW EXECUTE FUNCTION audit_row('id', 'kind', 'project_id', 'status', 'assigned_advisor', 'source');
CREATE TRIGGER eois_audit AFTER INSERT OR UPDATE ON public.eois FOR EACH ROW EXECUTE FUNCTION audit_row('id', 'project_id', 'eoi_type', 'status', 'developer_receipt', 'assigned_advisor');
CREATE TRIGGER assessment_findings_guard BEFORE INSERT OR DELETE OR UPDATE ON public.assessment_findings FOR EACH ROW EXECUTE FUNCTION assessment_findings_guard();
CREATE TRIGGER assessments_audit AFTER INSERT OR DELETE OR UPDATE ON public.assessments FOR EACH ROW EXECUTE FUNCTION audit_row('id', 'project_id', 'phase', 'property_kind', 'is_qa');
CREATE TRIGGER assessment_versions_audit AFTER INSERT OR UPDATE ON public.assessment_versions FOR EACH ROW EXECUTE FUNCTION audit_row('id', 'assessment_id', 'version_no', 'state', 'submitted_by', 'approved_by', 'approved_at');
CREATE TRIGGER assessment_versions_guard BEFORE UPDATE ON public.assessment_versions FOR EACH ROW EXECUTE FUNCTION assessment_versions_guard();
CREATE TRIGGER assessment_versions_touch BEFORE UPDATE ON public.assessment_versions FOR EACH ROW EXECUTE FUNCTION assessment_touch();
CREATE TRIGGER assessment_title_opinion_kept BEFORE DELETE OR UPDATE ON public.assessment_finding_internal FOR EACH ROW EXECUTE FUNCTION assessment_title_opinion_kept();
CREATE TRIGGER market_snapshots_guard BEFORE INSERT OR DELETE OR UPDATE ON public.market_snapshots FOR EACH ROW EXECUTE FUNCTION market_snapshots_guard();
CREATE TRIGGER second_opinions_touch BEFORE UPDATE ON public.second_opinions FOR EACH ROW EXECUTE FUNCTION assessment_touch();
CREATE TRIGGER second_opinions_guard BEFORE UPDATE ON public.second_opinions FOR EACH ROW EXECUTE FUNCTION second_opinions_guard();
CREATE TRIGGER second_opinion_homes_pin BEFORE INSERT OR UPDATE ON public.second_opinion_homes FOR EACH ROW EXECUTE FUNCTION second_opinion_homes_pin();
CREATE TRIGGER client_story_guard BEFORE INSERT OR UPDATE ON public.client_stories FOR EACH ROW EXECUTE FUNCTION private.guard_client_story();
CREATE TRIGGER client_stories_audit AFTER INSERT OR DELETE OR UPDATE ON public.client_stories FOR EACH ROW EXECUTE FUNCTION audit_row('id', 'state', 'byline', 'photo_path', 'project_id');
CREATE TRIGGER infra_projects_audit AFTER INSERT OR DELETE OR UPDATE ON public.infra_projects FOR EACH ROW EXECUTE FUNCTION audit_row('id', 'name', 'kind', 'status', 'last_checked');
CREATE TRIGGER infra_projects_touch BEFORE UPDATE ON public.infra_projects FOR EACH ROW EXECUTE FUNCTION assessment_touch();
CREATE TRIGGER builders_audit AFTER INSERT OR DELETE OR UPDATE ON public.builders FOR EACH ROW EXECUTE FUNCTION audit_row();

