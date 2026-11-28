begin;
alter table public.orders add column door_count integer check(door_count>0), add column starts_on date, add check(deadline is null or starts_on is null or deadline>=starts_on);
alter table public.orders alter column order_number set default ('MD-' || gen_random_uuid()::text);
alter table public.orders drop constraint orders_operations_status_check;
alter table public.orders add check(operations_status in ('open','draft','new','awaiting_stock','awaiting_assignment','assigned','scheduled','in_progress','on_hold','partially_completed','pending_review','completed','closed','cancelled'));
alter table public.shared_tasks add column order_id uuid references public.orders, add column instructions text, add column arrived_at timestamptz, add column started_at timestamptz, add column reviewed_at timestamptz, add unique(order_id,id);
alter table public.shared_tasks drop constraint shared_tasks_status_check;
alter table public.shared_tasks add check(status in ('assigned','accepted','in_progress','pending_review','returned','completed'));
alter table public.order_items add unique(order_id,id);
create table public.task_allocations (
 order_id uuid not null, task_id uuid not null, item_id uuid not null, quantity integer not null check(quantity>0),
 primary key(task_id,item_id), foreign key(order_id,task_id) references public.shared_tasks(order_id,id),
 foreign key(order_id,item_id) references public.order_items(order_id,id)
);
create function maydan_private.check_allocation() returns trigger language plpgsql set search_path='' as $$
declare capacity integer; allocated bigint;
begin
 select quantity into capacity from public.order_items where id=new.item_id for update;
 select coalesce(sum(quantity),0) into allocated from public.task_allocations where item_id=new.item_id;
 if allocated+new.quantity>capacity then raise exception 'Allocation exceeds order quantity'; end if;
 return new;
end $$;
create trigger check_allocation before insert on public.task_allocations for each row execute function maydan_private.check_allocation();
create table public.order_agreements(order_id uuid primary key references public.orders, total numeric(14,2) not null check(total>=0));
create table public.order_payments(id uuid primary key, order_id uuid not null references public.order_agreements, amount numeric(14,2) not null check(amount>0), paid_on date not null, method text not null, reference text, notes text);
create view public.order_balances with(security_invoker=true) as
 select a.order_id,a.total,coalesce(sum(p.amount),0) as paid,a.total-coalesce(sum(p.amount),0) as balance
 from public.order_agreements a left join public.order_payments p using(order_id) group by a.order_id,a.total;
create table public.order_doors(id uuid primary key default gen_random_uuid(),order_id uuid not null references public.orders,label text not null,unique(order_id,label),unique(order_id,id));
create table public.product_units(id uuid primary key default gen_random_uuid(),product_id uuid not null references public.products,serial text not null check(length(trim(serial))>0),unique(product_id,serial),unique(product_id,id));
create table public.installations(
 id uuid primary key, order_id uuid not null,task_id uuid not null,item_id uuid not null,door_id uuid not null,
 unit_id uuid references public.product_units, evidence_path text, notes text, recorded_at timestamptz not null default now(),
 status text not null default 'submitted' check(status in ('submitted','approved','returned')),
 foreign key(order_id,door_id) references public.order_doors(order_id,id),
 foreign key(order_id,task_id) references public.shared_tasks(order_id,id),
 foreign key(task_id,item_id) references public.task_allocations(task_id,item_id));
create unique index installed_unit_once on public.installations(unit_id) where status<>'returned';
create table public.field_reports(id uuid primary key,task_id uuid not null references public.shared_tasks,kind text not null check(kind in ('damage','loss','shortage','door','installation','site','customer','tools','other','extra_material')), description text not null,quantity integer check(quantity>0),evidence_path text,status text not null default 'pending' check(status in ('pending','approved','rejected','resolved')),created_at timestamptz not null default now());
alter table public.inventory_movements add column order_id uuid references public.orders, add column task_id uuid, add column item_id uuid, add column unit_id uuid,
 add foreign key(order_id,task_id) references public.shared_tasks(order_id,id), add foreign key(order_id,item_id) references public.order_items(order_id,id),
 add foreign key(product_id,unit_id) references public.product_units(product_id,id);
alter table public.inventory_movements add column worker_id uuid references public.members;
create table public.stock_positions(id uuid primary key default gen_random_uuid(),warehouse_id uuid references public.warehouses,worker_id uuid references public.members, product_id uuid not null references public.products,item_id uuid references public.order_items, bucket text not null check(bucket in ('available','reserved','in_transfer','custody','installed','damaged','lost')), quantity integer not null default 0 check(quantity>=0),check(num_nonnulls(warehouse_id,worker_id)=1),unique nulls not distinct(warehouse_id,worker_id,product_id,item_id,bucket));
alter table public.inventory_movements add column source_position uuid references public.stock_positions, add column destination_position uuid references public.stock_positions;
create function maydan_private.account_event() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into public.audit_events(actor_id,event_type,entity_type,entity_id,details)
 values(auth.uid(),lower(tg_op),tg_table_name, coalesce((to_jsonb(new)->>'id')::uuid,(to_jsonb(new)->>'order_id')::uuid),jsonb_build_object('after',to_jsonb(new),'before',to_jsonb(old)));
 return new;
end $$;
do $$
declare t text;
begin
 foreach t in array array['task_allocations','order_agreements','order_payments','order_doors','product_units','installations','field_reports','stock_positions'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from public, anon, authenticated',t);
 execute format('grant select on public.%I to authenticated',t);
 execute format('create policy owner_read on public.%I for select to authenticated using ((select maydan_private.is_owner()))',t);
 end loop;
 foreach t in array array['orders','order_items','shared_tasks','inventory_movements','task_allocations','order_agreements','order_payments','installations','field_reports','stock_positions','order_doors','product_units'] loop
 execute format('create trigger workflow_audit after insert or update on public.%I for each row execute function maydan_private.account_event()',t);
 end loop;
end $$;
revoke all on public.order_balances from public,anon,authenticated;
grant select on public.order_balances to authenticated;
create or replace function maydan_private.advance_shared_task(task_id uuid,expected text) returns void language plpgsql security definer set search_path='' as $$
begin
 if not maydan_private.session_current() or not maydan_private.active_employee(auth.uid()) then raise exception 'Unauthorized'; end if;
 update public.shared_tasks set status=case when order_id is null and expected='accepted' then 'completed' else case expected when 'assigned' then 'accepted' when 'accepted' then 'in_progress' when 'returned' then 'in_progress' when 'in_progress' then 'pending_review' end end,
 started_at=case when expected='accepted' then coalesce(started_at,now()) else started_at end
 where id=task_id and worker_id=auth.uid() and status=expected and expected in ('assigned','accepted','returned','in_progress');
 if not found then raise exception 'Task unavailable or changed'; end if;
end $$;
alter table public.inventory_movements alter column warehouse_id drop not null;
alter table public.inventory_movements drop constraint inventory_movements_movement_type_check;
alter table public.inventory_movements add check(movement_type in ('opening_balance','receipt','adjustment_in','transfer_in','transfer_out','issue','return','damage','loss','installation','reserve','release','dispatch','allocate'));
create function public.post_stock(command_key uuid, src uuid, dst uuid, qty integer, movement text, task uuid default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare a public.stock_positions; b public.stock_positions; previous public.inventory_movements; oid uuid; item uuid; event_id uuid;
begin
 if not maydan_private.is_owner() then raise exception 'Owner required'; end if;
 if command_key is null or dst is null or qty is null or qty<=0 or src=dst then raise exception 'Invalid movement'; end if;
 perform pg_advisory_xact_lock(hashtextextended(command_key::text,0));
 select * into previous from public.inventory_movements where idempotency_key=command_key::text;
 if found then
 if (previous.source_position,previous.destination_position,previous.quantity,previous.movement_type,previous.task_id) is distinct from (src,dst,qty,movement,task) then raise exception 'Conflicting retry'; end if;
 return previous.id; end if;
 perform 1 from public.stock_positions where id in(src,dst) order by id for update;
 select * into b from public.stock_positions where id=dst;
 select * into a from public.stock_positions where id=src;
 if b.id is null or (src is not null and (a.id is null or a.product_id<>b.product_id)) then raise exception 'Invalid positions'; end if;
 if not coalesce(case movement
 when 'receipt' then src is null and b.bucket='available' and b.warehouse_id is not null
 when 'reserve' then a.bucket='available' and b.bucket='reserved' and a.warehouse_id=b.warehouse_id and b.item_id is not null
 when 'release' then a.bucket='reserved' and b.bucket='available' and a.warehouse_id=b.warehouse_id
 when 'dispatch' then a.bucket='reserved' and b.bucket='in_transfer' and b.worker_id is not null
 when 'issue' then a.bucket='in_transfer' and b.bucket='custody' and a.worker_id=b.worker_id
 when 'allocate' then a.bucket='custody' and b.bucket='custody' and a.worker_id=b.worker_id and a.item_id is null and b.item_id is not null
 when 'installation' then a.bucket='custody' and b.bucket='installed' and a.worker_id=b.worker_id
 when 'damage' then a.bucket='custody' and b.bucket='damaged' and a.worker_id=b.worker_id
 when 'loss' then a.bucket='custody' and b.bucket='lost' and a.worker_id=b.worker_id
 when 'return' then a.worker_id is not null and b.warehouse_id is not null and ((a.bucket='damaged' and b.bucket='damaged') or (a.bucket='custody' and b.bucket='available'))
 else false end,false) then raise exception 'Invalid movement state'; end if;
 item:=coalesce(b.item_id,a.item_id);
 if a.item_id is not null and b.item_id is not null and a.item_id<>b.item_id then raise exception 'Different order items'; end if;
 if item is not null then select order_id into strict oid from public.order_items where id=item and product_id=b.product_id; end if;
 if task is not null and not exists(select from public.task_allocations ta join public.shared_tasks st on st.id=ta.task_id where ta.task_id=task and ta.item_id=item and st.worker_id=coalesce(b.worker_id,a.worker_id)) then raise exception 'Invalid assignment'; end if;
 if src is not null then update public.stock_positions set quantity=quantity-qty where id=src and quantity>=qty;
 if not found then raise exception 'Insufficient stock'; end if; end if;
 update public.stock_positions set quantity=quantity+qty where id=dst;
 insert into public.inventory_movements(product_id,warehouse_id,worker_id,order_id,item_id,task_id,quantity,movement_type,idempotency_key,source_position,destination_position)
 values(b.product_id,coalesce(b.warehouse_id,a.warehouse_id),coalesce(b.worker_id,a.worker_id),oid,item,task,qty,movement,command_key::text,src,dst) returning id into event_id;
 return event_id;
end $$;
revoke all on function public.post_stock(uuid,uuid,uuid,integer,text,uuid) from public,anon,authenticated;
-- Internal posting primitive. Future approved commands bind identity, serials and allocations.
create function public.record_payment(command_id uuid, target_order uuid, payment numeric, payment_date date, payment_method text, payment_ref text default null, payment_notes text default null)
returns void language plpgsql security definer set search_path='' as $$
declare agreed numeric; received numeric; previous public.order_payments;
begin
 if not maydan_private.is_owner() then raise exception 'Owner required'; end if;
 select total into strict agreed from public.order_agreements where order_id=target_order for update;
 select * into previous from public.order_payments where id=command_id;
 if found then
 if (previous.order_id,previous.amount,previous.paid_on,previous.method,previous.reference,previous.notes) is distinct from (target_order,payment,payment_date,payment_method,payment_ref,payment_notes) then raise exception 'Conflicting payment retry'; end if;
 return; end if;
 if payment<>round(payment,2) or length(trim(payment_method))=0 then raise exception 'Invalid payment'; end if;
 select coalesce(sum(amount),0) into received from public.order_payments where order_id=target_order;
 if received+payment>agreed then raise exception 'Amount exceeds balance'; end if;
 insert into public.order_payments values(command_id,target_order,payment,payment_date,payment_method,payment_ref,payment_notes);
 update public.orders set payment_status=case when received+payment=agreed then 'paid' else 'partial' end where id=target_order;
end $$;
revoke all on function public.record_payment(uuid,uuid,numeric,date,text,text,text) from public,anon;
grant execute on function public.record_payment(uuid,uuid,numeric,date,text,text,text) to authenticated;

create function maydan_private.check_installation() returns trigger language plpgsql set search_path='' as $$
declare product uuid; tracked boolean;
begin
 select p.id,p.serial_tracked into strict product,tracked from public.order_items i join public.products p on p.id=i.product_id where i.id=new.item_id;
 if (tracked and new.unit_id is null) or (new.unit_id is not null and not exists(select from public.product_units where id=new.unit_id and product_id=product)) then raise exception 'Invalid installation unit'; end if;
 return new;
end $$;
create trigger installation_product before insert or update on public.installations for each row execute function maydan_private.check_installation();
create unique index installed_item_per_door on public.installations(door_id,item_id) where status<>'returned';
commit;
