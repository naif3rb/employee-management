begin;
alter table public.members add column username text unique check (username ~ '^[a-z0-9_]{3,32}$'),
  add column status text not null default 'approved' check (status in ('pending','approved','rejected','suspended','disabled')),
  add column revoked_before timestamptz,
  add column decided_at timestamptz;
alter table public.members alter column status set default 'pending';

create function maydan_private.register_member() returns trigger
language plpgsql security definer set search_path='' as $$
declare n text := trim(new.raw_user_meta_data->>'full_name');
declare u text := lower(trim(new.raw_user_meta_data->>'username'));
begin
  if n is null or n !~ '^[A-Za-z]+([ .''-]+[A-Za-z]+)+$' or u is null then
    raise exception 'Invalid registration details';
  end if;
  insert into public.members(id,name,username,role,status) values(new.id,n,u,'employee','pending');
  insert into public.audit_events(actor_id,event_type,entity_type,entity_id)
    values(new.id,'registration_requested','member',new.id);
  return new;
end $$;
create trigger register_member after insert on auth.users for each row execute function maydan_private.register_member();

create function public.account_email(login_name text) returns text
language sql stable security definer set search_path='' as $$
  select u.email::text from auth.users u join public.members m on m.id=u.id where m.username=lower(login_name)
$$;
revoke all on function public.account_email(text) from public,anon,authenticated;
grant execute on function public.account_email(text) to service_role;

create function maydan_private.session_current() returns boolean language sql stable security definer set search_path='' as $$
  select exists(select from auth.sessions s join public.members m on m.id=s.user_id
    where s.id=(auth.jwt()->>'session_id')::uuid and m.id=auth.uid()
    and (m.revoked_before is null or s.created_at>m.revoked_before))
$$;
revoke all on function maydan_private.session_current() from public;
grant execute on function maydan_private.session_current() to authenticated;
create or replace function maydan_private.is_owner() returns boolean language sql stable security definer set search_path='' as $$
  select maydan_private.session_current() and exists(select from public.members where id=auth.uid() and role='owner' and status='approved')
$$;
create policy valid_member_session on public.members as restrictive for select to authenticated using(maydan_private.session_current());
create function maydan_private.active_employee(employee uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select from public.members where id=employee and role='employee' and status='approved')
$$;
revoke all on function maydan_private.active_employee(uuid) from public;
grant execute on function maydan_private.active_employee(uuid) to authenticated;
create policy active_tasks on public.shared_tasks as restrictive for select to authenticated
using(maydan_private.session_current() and (maydan_private.is_owner() or maydan_private.active_employee(auth.uid())));
create policy active_assignee on public.shared_tasks as restrictive for insert to authenticated
with check(maydan_private.active_employee(worker_id));
create or replace function maydan_private.advance_shared_task(task_id uuid, expected text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if expected is null or expected not in ('assigned', 'accepted') then
    raise exception 'Invalid task state';
  end if;

  update public.shared_tasks
  set status = case expected when 'assigned' then 'accepted' else 'completed' end
  where id = task_id and worker_id = auth.uid() and status = expected
    and exists (select 1 from public.members where id = auth.uid() and role = 'employee' and maydan_private.session_current() and public.members.status = 'approved');

  if not found then
    raise exception 'Task unavailable or already updated';
  end if;
end;
$$;
create function public.review_employee(target uuid, expected text, decision text, display_name text default null)
returns void language plpgsql security definer set search_path='' as $$
begin
  if not maydan_private.is_owner() or not (
    (expected='pending' and decision in ('approved','rejected')) or
    (expected='approved' and decision in ('suspended','disabled')) or
    (expected in ('suspended','disabled','rejected') and decision='approved') or
    (expected=decision and display_name is not null)
  ) then raise exception 'Invalid decision'; end if;
  update public.members set revoked_before=case when decision in ('disabled','suspended') then now() else revoked_before end, status=decision, name=coalesce(display_name,name),
    decided_at=case when status<>decision then now() else decided_at end
    where id=target and role='employee' and status=expected;
  if not found then raise exception 'Request changed'; end if;
  insert into public.audit_events(actor_id,event_type,entity_type,entity_id,details)
  values(auth.uid(),'account_review','member',target,jsonb_build_object('from',expected,'to',decision));
end $$;
revoke all on function public.review_employee(uuid,text,text,text) from public,anon;
grant execute on function public.review_employee(uuid,text,text,text) to authenticated;
create function public.end_employee_sessions(target uuid) returns void language plpgsql security definer set search_path='' as $$
begin
  if not maydan_private.is_owner() then raise exception 'Forbidden'; end if;
  update public.members set revoked_before=now() where id=target and role='employee';
  if not found then raise exception 'Employee unavailable'; end if;
  delete from auth.sessions where user_id=target;
  insert into public.audit_events(actor_id,event_type,entity_type,entity_id) values(auth.uid(),'sessions_ended','member',target);
end $$;
revoke all on function public.end_employee_sessions(uuid) from public,anon;
grant execute on function public.end_employee_sessions(uuid) to authenticated;
create function public.employee_logins() returns table(id uuid,last_login timestamptz)
language sql stable security definer set search_path='' as $$
  select m.id,u.last_sign_in_at from public.members m join auth.users u on u.id=m.id
  where maydan_private.is_owner() and m.role='employee'
$$;
revoke all on function public.employee_logins() from public,anon;
grant execute on function public.employee_logins() to authenticated;
commit;


