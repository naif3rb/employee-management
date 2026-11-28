begin;

create table public.customers (
  id uuid primary key default gen_random_uuid(),
  customer_code text not null unique,
  legal_name text not null check (char_length(btrim(legal_name)) between 2 and 180),
  entity_type text not null check (entity_type in ('company', 'institution', 'government', 'other')),
  status text not null default 'active' check (status in ('active', 'inactive')),
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.customer_contacts (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers(id),
  name text not null check (char_length(btrim(name)) between 2 and 120),
  title text,
  email text,
  phone text,
  is_primary boolean not null default false,
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);
create index customer_contacts_customer_idx on public.customer_contacts(customer_id);

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers(id),
  project_code text not null unique,
  name text not null check (char_length(btrim(name)) between 2 and 180),
  status text not null default 'active' check (status in ('active', 'on_hold', 'completed', 'cancelled')),
  site_address text,
  city text,
  map_url text check (map_url is null or char_length(map_url) <= 2000),
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  unique (customer_id, id)
);
create index projects_customer_idx on public.projects(customer_id);

create table public.warehouses (
  id uuid primary key default gen_random_uuid(),
  warehouse_code text not null unique,
  name text not null check (char_length(btrim(name)) between 2 and 120),
  city text,
  address text,
  active boolean not null default true,
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  sku text not null unique,
  name text not null check (char_length(btrim(name)) between 2 and 180),
  category text not null,
  unit text not null default 'piece' check (unit in ('piece', 'box', 'meter', 'set')),
  serial_tracked boolean not null default false,
  active boolean not null default true,
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique,
  customer_id uuid not null references public.customers(id),
  project_id uuid,
  operations_status text not null default 'open' check (operations_status in ('open', 'in_progress', 'completed', 'closed', 'cancelled')),
  installation_status text not null default 'not_scheduled' check (installation_status in ('not_scheduled', 'scheduled', 'in_progress', 'submitted', 'approved')),
  payment_status text not null default 'unpaid' check (payment_status in ('unpaid', 'partial', 'paid', 'refunded')),
  stock_status text not null default 'not_reserved' check (stock_status in ('not_reserved', 'reserved', 'issued', 'settled')),
  deadline date,
  site_address text,
  map_url text check (map_url is null or char_length(map_url) <= 2000),
  instructions text,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  foreign key (customer_id, project_id) references public.projects(customer_id, id)
);
create index orders_customer_created_idx on public.orders(customer_id, created_at desc);
create index orders_project_idx on public.orders(project_id) where project_id is not null;

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id),
  product_id uuid not null references public.products(id),
  quantity integer not null check (quantity > 0),
  installed_quantity integer not null default 0 check (installed_quantity between 0 and quantity),
  is_demo boolean not null default false,
  unique (order_id, product_id)
);
create index order_items_product_idx on public.order_items(product_id);

create table public.inventory_movements (
  id uuid primary key default gen_random_uuid(),
  warehouse_id uuid not null references public.warehouses(id),
  product_id uuid not null references public.products(id),
  movement_type text not null check (movement_type in ('opening_balance', 'receipt', 'adjustment_in', 'transfer_in', 'transfer_out', 'issue', 'return', 'damage', 'loss', 'installation')),
  quantity integer not null check (quantity > 0),
  serial_number text,
  idempotency_key text not null unique,
  notes text,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  check (serial_number is null or char_length(btrim(serial_number)) between 1 and 120)
);
create index inventory_movements_stock_idx on public.inventory_movements(warehouse_id, product_id, created_at desc);
create unique index inventory_serial_unique_idx on public.inventory_movements(product_id, serial_number) where serial_number is not null;

create table public.audit_events (
  id bigint generated always as identity primary key,
  actor_id uuid references auth.users(id),
  event_type text not null check (char_length(btrim(event_type)) between 2 and 100),
  entity_type text not null check (char_length(btrim(entity_type)) between 2 and 100),
  entity_id uuid,
  details jsonb not null default '{}'::jsonb,
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);
create index audit_events_entity_idx on public.audit_events(entity_type, entity_id, created_at desc);

do $$
declare table_name text;
begin
  foreach table_name in array array[
    'customers', 'customer_contacts', 'projects', 'warehouses', 'products',
    'orders', 'order_items', 'inventory_movements', 'audit_events'
  ] loop
    execute format('alter table public.%I enable row level security', table_name);
    execute format('revoke all on public.%I from anon, authenticated', table_name);
    execute format('grant select, insert, update on public.%I to authenticated', table_name);
    execute format(
      'create policy %I on public.%I for select to authenticated using ((select maydan_private.is_owner()))',
      table_name || '_owner_read', table_name
    );
    if table_name <> 'audit_events' then
      execute format(
        'create policy %I on public.%I for insert to authenticated with check ((select maydan_private.is_owner()))',
        table_name || '_owner_insert', table_name
      );
      execute format(
        'create policy %I on public.%I for update to authenticated using ((select maydan_private.is_owner())) with check ((select maydan_private.is_owner()))',
        table_name || '_owner_update', table_name
      );
    end if;
  end loop;
end;
$$;
revoke all on public.audit_events from authenticated;
grant select, insert on public.audit_events to authenticated;
create policy audit_events_owner_insert on public.audit_events for insert to authenticated
with check ((select maydan_private.is_owner()) and actor_id = (select auth.uid()));
revoke usage, select on sequence public.audit_events_id_seq from anon, authenticated;
grant usage, select on sequence public.audit_events_id_seq to authenticated;

-- Synthetic seed records are clearly flagged and contain no real customer contacts.
insert into public.customers (customer_code, legal_name, entity_type, is_demo)
values
  ('DEMO-CUST-001', '[تجريبي] شركة ميدان النموذجية', 'company', true),
  ('DEMO-CUST-002', '[تجريبي] مؤسسة المثال للخدمات', 'institution', true);

insert into public.customer_contacts (customer_id, name, title, is_primary, is_demo)
select id, '[تجريبي] مسؤول التواصل', 'مسؤول موقع', true, true
from public.customers where customer_code in ('DEMO-CUST-001', 'DEMO-CUST-002');

insert into public.projects (customer_id, project_code, name, status, site_address, city, is_demo)
select id, 'DEMO-PROJ-001', '[تجريبي] مشروع الرياض الأول', 'active', '[عنوان تجريبي]', 'الرياض', true
from public.customers where customer_code = 'DEMO-CUST-001'
union all
select id, 'DEMO-PROJ-002', '[تجريبي] مشروع جدة النموذجي', 'active', '[عنوان تجريبي]', 'جدة', true
from public.customers where customer_code = 'DEMO-CUST-002';

insert into public.warehouses (warehouse_code, name, city, address, is_demo)
values
  ('DEMO-WH-001', '[تجريبي] المستودع الرئيسي', 'الرياض', '[عنوان تجريبي]', true),
  ('DEMO-WH-002', '[تجريبي] مستودع المنطقة الغربية', 'جدة', '[عنوان تجريبي]', true);

insert into public.products (sku, name, category, unit, serial_tracked, is_demo)
values
  ('DEMO-SKU-001', '[تجريبي] قفل ذكي', 'أقفال ذكية', 'piece', true, true),
  ('DEMO-SKU-002', '[تجريبي] لوحة تحكم', 'أنظمة تحكم', 'piece', true, true),
  ('DEMO-SKU-003', '[تجريبي] حساس باب', 'حساسات', 'piece', false, true);

insert into public.orders (order_number, customer_id, project_id, operations_status, installation_status, payment_status, stock_status, is_demo)
select 'DEMO-ORD-001', c.id, p.id, 'open', 'scheduled', 'unpaid', 'not_reserved', true
from public.customers c join public.projects p on p.customer_id = c.id
where c.customer_code = 'DEMO-CUST-001' and p.project_code = 'DEMO-PROJ-001'
union all
select 'DEMO-ORD-002', c.id, p.id, 'in_progress', 'in_progress', 'unpaid', 'not_reserved', true
from public.customers c join public.projects p on p.customer_id = c.id
where c.customer_code = 'DEMO-CUST-002' and p.project_code = 'DEMO-PROJ-002';

insert into public.order_items (order_id, product_id, quantity, installed_quantity, is_demo)
select o.id, p.id, 20, 0, true from public.orders o cross join public.products p
where o.order_number = 'DEMO-ORD-001' and p.sku = 'DEMO-SKU-001'
union all
select o.id, p.id, 8, 0, true from public.orders o cross join public.products p
where o.order_number = 'DEMO-ORD-001' and p.sku = 'DEMO-SKU-002'
union all
select o.id, p.id, 12, 0, true from public.orders o cross join public.products p
where o.order_number = 'DEMO-ORD-002' and p.sku = 'DEMO-SKU-001';

insert into public.inventory_movements (warehouse_id, product_id, movement_type, quantity, idempotency_key, notes, is_demo)
select w.id, p.id, 'opening_balance', 40, 'DEMO-SEED:WH001:SKU001', '[تجريبي] رصيد افتتاحي', true
from public.warehouses w cross join public.products p
where w.warehouse_code = 'DEMO-WH-001' and p.sku = 'DEMO-SKU-001'
union all
select w.id, p.id, 'opening_balance', 10, 'DEMO-SEED:WH001:SKU002', '[تجريبي] رصيد افتتاحي', true
from public.warehouses w cross join public.products p
where w.warehouse_code = 'DEMO-WH-001' and p.sku = 'DEMO-SKU-002'
union all
select w.id, p.id, 'opening_balance', 25, 'DEMO-SEED:WH002:SKU001', '[تجريبي] رصيد افتتاحي', true
from public.warehouses w cross join public.products p
where w.warehouse_code = 'DEMO-WH-002' and p.sku = 'DEMO-SKU-001'
union all
select w.id, p.id, 'opening_balance', 30, 'DEMO-SEED:WH002:SKU003', '[تجريبي] رصيد افتتاحي', true
from public.warehouses w cross join public.products p
where w.warehouse_code = 'DEMO-WH-002' and p.sku = 'DEMO-SKU-003';

insert into public.audit_events (actor_id, event_type, entity_type, entity_id, details, is_demo)
select m.id, 'demo_seeded', 'database', null, '{"source":"synthetic_seed","migration":"202611280002_data_foundation_demo"}'::jsonb, true
from public.members m where m.role = 'owner'
order by m.id limit 1;

commit;
