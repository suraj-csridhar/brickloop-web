-- Listings and admin console simplification (30 Dec 2026). Additive only: two optional public columns on projects and one
-- private table. Nothing existing is renamed, dropped or rewritten, so an older page keeps working against this database.
--
-- projects.development: what a property page's "The Development" and "The Neighbourhood" sections show, as the
--   developer states it. One object with these optional keys, each a short text (up to 120 characters) or a list of up to
--   20 short texts:
--     extent, towers, floors, total_homes, density, open_space   (texts, for example "7.5 acres", "G+24")
--     connectivity, work_hubs, social                             (lists, for example "Hebbal metro station, 2.1 km")
--   Texts, not numbers, because developers state these in mixed units ("2 towers of G+24 and 1 of G+18").
-- projects.strengths: up to 8 public key strengths (Why we selected it), up to 200 characters each.
-- Both are public once the listing is published, like amenities and specifications. Existing projects RLS, the publication
-- guard and the audit trigger cover them as they are. Ideal buyer reuses the existing projects.suits column, sizes reuse
-- carpet_sqft_min and carpet_sqft_max, and compromises reuse selection_compromise.
--
-- project_notes: internal advisory notes, one per listing, never public. projects is readable by anyone for published rows,
-- so these notes cannot live there. Readable and writable by the people who work on listings (Super Admin, Content Manager
-- and Sales, as private.has_role already treats them); never by members or visitors. Deleted with its listing.

alter table public.projects
  add column development jsonb not null default '{}'::jsonb,
  add column strengths jsonb not null default '[]'::jsonb,
  add constraint projects_development_shape check (
    jsonb_typeof(development) = 'object'
    and (development - array['extent', 'towers', 'floors', 'total_homes', 'density', 'open_space', 'connectivity', 'work_hubs', 'social']) = '{}'::jsonb
    and (not development ? 'extent' or (jsonb_typeof(development -> 'extent') = 'string' and char_length(development ->> 'extent') <= 120 and development ->> 'extent' ~ '[^[:space:]]'))
    and (not development ? 'towers' or (jsonb_typeof(development -> 'towers') = 'string' and char_length(development ->> 'towers') <= 120 and development ->> 'towers' ~ '[^[:space:]]'))
    and (not development ? 'floors' or (jsonb_typeof(development -> 'floors') = 'string' and char_length(development ->> 'floors') <= 120 and development ->> 'floors' ~ '[^[:space:]]'))
    and (not development ? 'total_homes' or (jsonb_typeof(development -> 'total_homes') = 'string' and char_length(development ->> 'total_homes') <= 120 and development ->> 'total_homes' ~ '[^[:space:]]'))
    and (not development ? 'density' or (jsonb_typeof(development -> 'density') = 'string' and char_length(development ->> 'density') <= 120 and development ->> 'density' ~ '[^[:space:]]'))
    and (not development ? 'open_space' or (jsonb_typeof(development -> 'open_space') = 'string' and char_length(development ->> 'open_space') <= 120 and development ->> 'open_space' ~ '[^[:space:]]'))
    and (not development ? 'connectivity' or (jsonb_typeof(development -> 'connectivity') = 'array' and jsonb_array_length(development -> 'connectivity') <= 20
         and not jsonb_path_exists(development -> 'connectivity', '$[*] ? (@.type() != "string" || @ like_regex "^\\s*$" || @ like_regex "^.{121}" flag "s")')))
    and (not development ? 'work_hubs' or (jsonb_typeof(development -> 'work_hubs') = 'array' and jsonb_array_length(development -> 'work_hubs') <= 20
         and not jsonb_path_exists(development -> 'work_hubs', '$[*] ? (@.type() != "string" || @ like_regex "^\\s*$" || @ like_regex "^.{121}" flag "s")')))
    and (not development ? 'social' or (jsonb_typeof(development -> 'social') = 'array' and jsonb_array_length(development -> 'social') <= 20
         and not jsonb_path_exists(development -> 'social', '$[*] ? (@.type() != "string" || @ like_regex "^\\s*$" || @ like_regex "^.{121}" flag "s")')))),
  add constraint projects_strengths_list check (
    jsonb_typeof(strengths) = 'array' and jsonb_array_length(strengths) <= 8
    and not jsonb_path_exists(strengths, '$[*] ? (@.type() != "string" || @ like_regex "^\\s*$" || @ like_regex "^.{201}" flag "s")'));

-- projects uses column grants: the new columns need their own, like every other column.
grant select (development, strengths) on public.projects to anon, authenticated;
grant insert (development, strengths), update (development, strengths) on public.projects to authenticated;

create table public.project_notes (
  project_id text primary key references public.projects(id) on delete cascade,
  notes text not null check (char_length(notes) between 1 and 4000 and notes ~ '[^[:space:]]'),
  updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid()
);

create function private.touch_project_note() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end $$;
create trigger project_notes_touch before insert or update on public.project_notes
  for each row execute function private.touch_project_note();
create trigger project_notes_audit after insert or update or delete on public.project_notes
  for each row execute function public.audit_row();

alter table public.project_notes enable row level security;
create policy project_notes_read on public.project_notes for select to authenticated
  using (private.has_role('listings_editor') or private.has_role('approver'));
create policy project_notes_add on public.project_notes for insert to authenticated
  with check (private.has_role('listings_editor') or private.has_role('approver'));
create policy project_notes_edit on public.project_notes for update to authenticated
  using (private.has_role('listings_editor') or private.has_role('approver'))
  with check (private.has_role('listings_editor') or private.has_role('approver'));
create policy project_notes_clear on public.project_notes for delete to authenticated
  using (private.has_role('listings_editor') or private.has_role('approver'));
revoke all on public.project_notes from anon, authenticated;
grant select, insert, update, delete on public.project_notes to authenticated;

notify pgrst, 'reload schema';
