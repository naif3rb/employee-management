begin;

create table public.members (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 100),
  role text not null check (role in ('owner', 'employee'))
);

create table public.shared_tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 1 and 150),
  worker_id uuid not null references public.members(id),
  deadline date,
  map_url text check (map_url is null or char_length(map_url) <= 2000),
  status text not null default 'assigned' check (status in ('assigned', 'accepted', 'completed')),
  created_at timestamptz not null default now()
);

create index shared_tasks_worker_idx on public.shared_tasks(worker_id, created_at desc);

alter table public.members enable row level security;
alter table public.shared_tasks enable row level security;
revoke all on public.members, public.shared_tasks from anon, authenticated;
grant select on public.members, public.shared_tasks to authenticated;
grant insert (title, worker_id, deadline, map_url) on public.shared_tasks to authenticated;

create schema maydan_private;
revoke all on schema maydan_private from public;
grant usage on schema maydan_private to authenticated;

create function maydan_private.is_owner() returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.members where id = auth.uid() and role = 'owner');
$$;

revoke all on function maydan_private.is_owner() from public;
grant execute on function maydan_private.is_owner() to authenticated;

create policy member_read on public.members for select to authenticated
using (id = (select auth.uid()) or (role = 'employee' and (select maydan_private.is_owner())));

create policy task_read on public.shared_tasks for select to authenticated
using (worker_id = (select auth.uid()) or (select maydan_private.is_owner()));

create policy task_create on public.shared_tasks for insert to authenticated
with check (
  (select maydan_private.is_owner())
  and exists (select 1 from public.members where id = worker_id and role = 'employee')
);

create function maydan_private.advance_shared_task(task_id uuid, expected text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if expected is null or expected not in ('assigned', 'accepted') then
    raise exception 'Invalid task state';
  end if;

  update public.shared_tasks
  set status = case expected when 'assigned' then 'accepted' else 'completed' end
  where id = task_id and worker_id = auth.uid() and status = expected
    and exists (select 1 from public.members where id = auth.uid() and role = 'employee');

  if not found then
    raise exception 'Task unavailable or already updated';
  end if;
end;
$$;

revoke all on function maydan_private.advance_shared_task(uuid, text) from public;
grant execute on function maydan_private.advance_shared_task(uuid, text) to authenticated;

create function public.advance_shared_task(task_id uuid, expected text)
returns void language sql security invoker set search_path = ''
as $$
  select maydan_private.advance_shared_task(task_id, expected);
$$;

revoke all on function public.advance_shared_task(uuid, text) from public;
grant execute on function public.advance_shared_task(uuid, text) to authenticated;

commit;
