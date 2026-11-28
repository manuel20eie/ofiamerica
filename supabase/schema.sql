-- OfiAmérica · Gestión de clientes
-- Pegar completo en Supabase > SQL Editor > New query > Run.
-- Se puede volver a ejecutar sin perder datos.

-- 1. Quién puede usar el sistema: solo los correos de esta lista.
create table if not exists public.allowed_users (
  email text primary key,
  name text,
  created_at timestamptz not null default now()
);
alter table public.allowed_users enable row level security;

-- >>> Cambia este correo por el tuyo antes de ejecutar (el mismo con el que creas tu usuario) <<<
insert into public.allowed_users (email, name) values ('TU_CORREO@ejemplo.com', 'Administradora')
on conflict (email) do nothing;

create or replace function public.is_allowed() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.allowed_users a
    where lower(a.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;

drop policy if exists "ver mi acceso" on public.allowed_users;
create policy "ver mi acceso" on public.allowed_users for select to authenticated using (public.is_allowed());

-- 2. Clientes (cada ficha es un documento con sus etapas, bitácora y contratos).
create table if not exists public.clients (
  id uuid primary key,
  data jsonb not null,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid()
);
alter table public.clients enable row level security;
drop policy if exists "equipo" on public.clients;
create policy "equipo" on public.clients for all to authenticated
  using (public.is_allowed()) with check (public.is_allowed());

-- 3. Ajustes compartidos (plazos de alerta, montos, nueva dirección).
create table if not exists public.settings (
  id int primary key default 1 check (id = 1),
  data jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid()
);
alter table public.settings enable row level security;
drop policy if exists "equipo" on public.settings;
create policy "equipo" on public.settings for all to authenticated
  using (public.is_allowed()) with check (public.is_allowed());

-- 4. Historial de cambios: quién cambió qué y cuándo (no se puede editar desde la app).
create table if not exists public.audit_log (
  id bigint generated always as identity primary key,
  table_name text not null,
  row_id text not null,
  action text not null,
  old_data jsonb,
  new_data jsonb,
  changed_by uuid default auth.uid(),
  changed_by_email text default (auth.jwt() ->> 'email'),
  changed_at timestamptz not null default now()
);
alter table public.audit_log enable row level security;
drop policy if exists "leer historial" on public.audit_log;
create policy "leer historial" on public.audit_log for select to authenticated using (public.is_allowed());

create or replace function public.touch_and_audit() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op in ('INSERT','UPDATE') then
    new.updated_at := now();
    new.updated_by := auth.uid();
  end if;
  insert into public.audit_log (table_name, row_id, action, old_data, new_data)
  values (tg_table_name,
          coalesce((case when tg_op = 'DELETE' then old.id else new.id end)::text, ''),
          tg_op,
          case when tg_op in ('UPDATE','DELETE') then to_jsonb(old) -> 'data' end,
          case when tg_op in ('INSERT','UPDATE') then to_jsonb(new) -> 'data' end);
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;

drop trigger if exists clients_audit on public.clients;
create trigger clients_audit before insert or update or delete on public.clients
  for each row execute function public.touch_and_audit();
drop trigger if exists settings_audit on public.settings;
create trigger settings_audit before insert or update or delete on public.settings
  for each row execute function public.touch_and_audit();

-- 5. Cambios en vivo entre equipos (iPhone y Windows ven lo mismo al instante).
alter table public.clients replica identity full;
do $$ begin
  begin alter publication supabase_realtime add table public.clients; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.settings; exception when duplicate_object then null; end;
end $$;

-- 6. Permisos de acceso para usuarios con sesión iniciada (las reglas RLS de arriba siguen filtrando).
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.clients to authenticated;
grant select, insert, update, delete on public.settings to authenticated;
grant select on public.allowed_users to authenticated;
grant select on public.audit_log to authenticated;
grant execute on function public.is_allowed() to authenticated;
