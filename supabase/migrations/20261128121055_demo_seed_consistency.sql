begin;

-- A serial can appear on multiple rows as it moves through the ledger.
drop index if exists public.inventory_serial_unique_idx;

-- Serial registry and lifecycle will be added in the catalog/inventory phase.
update public.products
set serial_tracked = false
where sku = 'DEMO-SKU-001' and is_demo;

-- Do not imply a scheduled or active installation without its appointment/task rows.
update public.orders
set operations_status = 'open', installation_status = 'not_scheduled'
where order_number in ('DEMO-ORD-001', 'DEMO-ORD-002') and is_demo;

commit;
