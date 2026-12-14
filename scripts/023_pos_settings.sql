-- La aplicación valida el rol antes de usar el cliente de servicio.
create table if not exists public.pos_settings (
  id text primary key check (id = 'singleton'),
  settings jsonb not null check (jsonb_typeof(settings) = 'object'),
  updated_by uuid not null,
  updated_at timestamptz not null default now()
);
alter table public.pos_settings enable row level security;
revoke all on table public.pos_settings from public, anon, authenticated;
grant select, insert, update on table public.pos_settings to service_role;
