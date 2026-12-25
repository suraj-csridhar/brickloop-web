-- Undoes 20261225090000_brochure_requests_possession.sql (BL-030).
-- The possession status columns and the brochure delivery attempts are removed; the older free-text possession is untouched.
-- Brochure requests already made stay in briefs. Afterwards the old site code reads the free text again.

drop function if exists public.brochure_request_start(text, text, uuid, text, uuid);
drop function if exists public.brochure_request_finish(uuid, boolean, text, text, timestamptz);
drop table if exists public.brochure_deliveries;

drop trigger if exists briefs_enqueue on public.briefs;
create trigger briefs_enqueue after insert on public.briefs for each row execute function public.briefs_enqueue();

alter table public.briefs drop constraint if exists briefs_has_person;
alter table public.briefs add constraint briefs_has_person check (
  user_id is not null
  or (consent_wording is not null
      and (contact_name is not null or payload ->> 'intent' = 'second_opinion')
      and (contact_phone is not null or nullif(btrim(payload ->> 'email'), '') is not null))) not valid;

update storage.buckets set public = true where id = 'listing-brochures';

drop trigger if exists projects_possession on public.projects;
drop function if exists private.check_possession();
alter table public.projects drop constraint if exists projects_possession_status_check;
alter table public.projects
  drop column if exists possession_status, drop column if exists possession_year, drop column if exists possession_month,
  drop column if exists possession_quarter, drop column if exists possession_review;

create or replace function public.review_project_change(change uuid, approve boolean, note text default null::text)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare c public.project_changes; why text := left(nullif(btrim(coalesce(note, '')), ''), 500);
begin
  if not private.has_role('approver') then raise exception 'only an approver or admin can review'; end if;
  select * into c from public.project_changes where id = change and state = 'submitted' for update;
  if not found then raise exception 'nothing to review'; end if;
  if not approve and why is null then raise exception 'Say why the change is not approved.'; end if;
  if approve then
    update public.projects set
      price_label        = coalesce(c.proposed ->> 'price_label', price_label),
      price_from_inr     = coalesce((c.proposed ->> 'price_from_inr')::bigint, price_from_inr),
      all_in_from_inr    = coalesce((c.proposed ->> 'all_in_from_inr')::bigint, all_in_from_inr),
      all_in_note        = coalesce(c.proposed ->> 'all_in_note', all_in_note),
      availability       = coalesce(c.proposed ->> 'availability', availability),
      construction_status= coalesce(c.proposed ->> 'construction_status', construction_status),
      sales_stage        = coalesce((c.proposed ->> 'sales_stage')::public.sales_stage, sales_stage),
      possession         = coalesce(c.proposed ->> 'possession', possession),
      checked_on         = coalesce((c.proposed ->> 'checked_on')::date, checked_on),
      sources            = coalesce(c.proposed -> 'sources', sources)
    where id = c.project_id;
  end if;
  update public.project_changes set state = case when approve then 'approved'::public.change_state
                                                  else 'rejected'::public.change_state end,
         reviewed_by = auth.uid(), reviewed_at = now(), review_note = why
   where id = change;
end $function$;

notify pgrst, 'reload schema';
