-- Juegos de ruedas de una sesión (lo que en la app se llama «stint» al montarlo):
-- cada juego tiene nombre y su propia presión objetivo en caliente. Se monta uno
-- al empezar (is_start) y, en cada cambio de ruedas, la ficha de boxes dice
-- cuál se pone (pit_stops.tyre_set_id). Un juego se puede volver a montar.
-- Todo es nuevo y opcional: lo que ya hay no cambia.

create table if not exists public.tyre_sets (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 40),
  target_pressure numeric(5, 2) check (target_pressure is null or (target_pressure > 0 and target_pressure <= 100)),
  target_pressure_unit text check (target_pressure_unit is null or target_pressure_unit in ('bar', 'psi')),
  is_start boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Un número sin unidad no se puede comparar.
  constraint tyre_sets_target_pair check ((target_pressure is null) = (target_pressure_unit is null))
);

create index if not exists tyre_sets_session_id_idx on public.tyre_sets(session_id);
-- Solo un juego de salida por sesión.
create unique index if not exists tyre_sets_one_start on public.tyre_sets(session_id) where is_start;

-- Límite de juegos por sesión y un único juego de salida: al marcar uno, el
-- anterior deja de serlo. Un juego no cambia de sesión.
create or replace function public.check_tyre_set()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.session_id <> old.session_id then
    raise exception 'Un juego de ruedas no puede cambiar de sesión.' using errcode = 'P0001';
  end if;
  if tg_op = 'INSERT' and (select count(*) from public.tyre_sets t where t.session_id = new.session_id) >= 30 then
    raise exception 'Máximo 30 juegos de ruedas por sesión.' using errcode = 'P0001';
  end if;
  if new.is_start then
    update public.tyre_sets set is_start = false
      where session_id = new.session_id and id <> new.id and is_start;
  end if;
  new.name := btrim(new.name);
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists tyre_sets_check on public.tyre_sets;
create trigger tyre_sets_check before insert or update on public.tyre_sets
  for each row execute function public.check_tyre_set();

revoke all on function public.check_tyre_set() from public, anon, authenticated;

alter table public.tyre_sets enable row level security;

drop policy if exists "tyre_sets_owner_all" on public.tyre_sets;
create policy "tyre_sets_owner_all" on public.tyre_sets for all to authenticated
  using (exists (select 1 from public.sessions s where s.id = tyre_sets.session_id and s.user_id = (select auth.uid())))
  with check (exists (select 1 from public.sessions s where s.id = tyre_sets.session_id and s.user_id = (select auth.uid())));

revoke all on public.tyre_sets from anon;
revoke truncate, references, trigger on public.tyre_sets from authenticated;

-- Juego que se monta en esta parada (solo si se cambian las ruedas).
alter table public.pit_stops
  add column if not exists tyre_set_id uuid references public.tyre_sets(id) on delete set null;

create index if not exists pit_stops_tyre_set_id_idx on public.pit_stops(tyre_set_id);

-- La ficha tiene que ser de un evento de la misma sesión, y el juego también.
create or replace function public.check_pit_stop()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.events e
    where e.id = new.event_id and e.session_id = new.session_id
  ) then
    raise exception 'La parada no corresponde a un evento de esta sesión.' using errcode = 'P0001';
  end if;
  if new.tyre_set_id is not null and not exists (
    select 1 from public.tyre_sets t
    where t.id = new.tyre_set_id and t.session_id = new.session_id
  ) then
    raise exception 'El juego de ruedas no es de esta sesión.' using errcode = 'P0001';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

revoke all on function public.check_pit_stop() from public, anon, authenticated;
