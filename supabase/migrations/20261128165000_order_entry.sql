begin;
create function public.create_work_order(request_id uuid, customer uuid, project uuid, doors integer, items jsonb, agreement numeric, deposit numeric, method text, start_date date, due date, address text, map text, notes text)
returns uuid language plpgsql security definer set search_path='' as $$
declare line jsonb;
begin
 if not maydan_private.is_owner() then raise exception 'Forbidden'; end if;
 if doors is null or doors<=0 or agreement is null or agreement<0 or deposit is null or deposit<0 or deposit>agreement or jsonb_typeof(items) is distinct from 'array' or jsonb_array_length(items) not between 1 and 100 then raise exception 'Invalid order'; end if;
 insert into public.orders(id,customer_id,project_id,door_count,starts_on,deadline,site_address,map_url,instructions,operations_status)
 values(request_id,customer,project,doors,start_date,due,address,map,notes,'new');
 for line in select value from jsonb_array_elements(items) loop
 insert into public.order_items(order_id,product_id,quantity) values(request_id,(line->>'product')::uuid,(line->>'quantity')::integer);
 end loop;
 insert into public.order_agreements values(request_id,agreement);
 if deposit>0 then perform public.record_payment(request_id,request_id,deposit,current_date,method,null,null); end if;
 return request_id;
end $$;
create function public.assign_order_item(request_id uuid,item uuid,worker uuid,qty integer,title text)
returns void language plpgsql security definer set search_path='' as $$
declare o public.orders;
begin
 if not maydan_private.is_owner() or not maydan_private.active_employee(worker) then raise exception 'Forbidden'; end if;
 select orders.* into strict o from public.orders join public.order_items i on i.order_id=orders.id where i.id=item for update of orders;
 if o.operations_status in ('completed','closed','cancelled') then raise exception 'Order unavailable'; end if;
 insert into public.shared_tasks(id,order_id,worker_id,title,deadline,map_url,instructions) values(request_id,o.id,worker,title,o.deadline,o.map_url,o.instructions);
 insert into public.task_allocations values(o.id,request_id,item,qty);
 if o.operations_status in ('new','open','awaiting_assignment') then update public.orders set operations_status='assigned' where id=o.id; end if;
end $$;
revoke all on function public.create_work_order(uuid,uuid,uuid,integer,jsonb,numeric,numeric,text,date,date,text,text,text),public.assign_order_item(uuid,uuid,uuid,integer,text) from public,anon;
grant execute on function public.create_work_order(uuid,uuid,uuid,integer,jsonb,numeric,numeric,text,date,date,text,text,text),public.assign_order_item(uuid,uuid,uuid,integer,text) to authenticated;
create function public.review_order_task(task uuid, approve boolean) returns void language plpgsql security definer set search_path='' as $$
begin
 if not maydan_private.is_owner() then raise exception 'Forbidden'; end if;
 update public.shared_tasks set reviewed_at=now(),status=case when approve then 'completed' else 'returned' end
 where id=task and order_id is not null and status='pending_review';
 if not found then raise exception 'Task changed'; end if;
end $$;
revoke all on function public.review_order_task(uuid,boolean) from public,anon;
grant execute on function public.review_order_task(uuid,boolean) to authenticated;
commit;
