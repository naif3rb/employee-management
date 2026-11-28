begin;

update public.audit_events
set actor_id = null,
    details = jsonb_set(details, '{migration}', '"20261128120653_data_foundation_demo"'::jsonb, true)
where event_type = 'demo_seeded'
  and is_demo
  and details ->> 'source' = 'synthetic_seed';

commit;
