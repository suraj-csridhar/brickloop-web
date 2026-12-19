-- Isolated fixture only, with stubbed auth.uid and private.has_role using app.actor and app.staff.
begin;
set local role authenticated;
set local app.staff='listings_editor';
set local app.actor='00000000-0000-0000-0000-000000000001';
insert into public.client_stories(byline,quote) values('Fixture','Test quote');
do $$ begin
  begin
    update public.client_stories set state='review';
    raise exception 'missing consent accepted';
  exception when raise_exception then if sqlerrm <> 'Permission required' then raise; end if; end;
end $$;
update public.client_stories set permission=true;
update public.client_stories set state='review';
set local app.staff='approver';
do $$ begin
  begin
    update public.client_stories set state='published';
    raise exception 'self approval accepted';
  exception when raise_exception then if sqlerrm not like 'A different approver%' then raise; end if; end;
end $$;
set local role anon;
do $$ begin if exists(select id from public.client_stories) then raise exception 'review leaked'; end if; end $$;
set local role authenticated;
set local app.actor='00000000-0000-0000-0000-000000000002';
update public.client_stories set state='published';
set local role anon;
do $$ begin if (select count(id) from public.client_stories)<>1 then raise exception 'published story missing'; end if; end $$;
set local role authenticated;
update public.client_stories set state='withdrawn';
set local role anon;
do $$ begin if exists(select id from public.client_stories) then raise exception 'withdrawn story leaked'; end if; end $$;
rollback;
