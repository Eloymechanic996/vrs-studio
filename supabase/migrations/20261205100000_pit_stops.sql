-- Ficha de parada en boxes: lo que se apunta mientras el coche está parado
-- (comentarios del piloto, temperaturas y presiones de las 4 ruedas, daños,
-- gasolina y cambio de ruedas). Una ficha por cada evento "Pit In".

-- Ruedas: {"fl": {"in": 85, "mid": 82, "out": 80, "p": 0.9}, "fr": {...}, "rl": {...}, "rr": {...}}
-- fl/fr = delantera izquierda/derecha, rl/rr = trasera; in/mid/out = interior/medio/exterior (°C); p = presión.
create or replace function public.valid_pit_tyres(t jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select jsonb_typeof(t) = 'object'
    and not exists (
      select 1
      from jsonb_each(t) as w(k, v)
      where w.k not in ('fl', 'fr', 'rl', 'rr')
         or jsonb_typeof(w.v) <> 'object'
         or exists (
           select 1
           from jsonb_each(w.v) as f(k, v)
           where f.k not in ('in', 'mid', 'out', 'p')
              or jsonb_typeof(f.v) <> 'number'
              or (f.v #>> '{}')::numeric < -30
              or (f.v #>> '{}')::numeric > 300
         )
    );
$$;

create table if not exists public.pit_stops (
  event_id uuid primary key references public.events(id) on delete cascade,
  session_id uuid not null references public.sessions(id) on delete cascade,
  driver_comments text check (char_length(driver_comments) <= 1000),
  tyres jsonb not null default '{}'::jsonb
    check (public.valid_pit_tyres(tyres) and pg_column_size(tyres) <= 2000),
  pressure_unit text not null default 'bar' check (pressure_unit in ('bar', 'psi')),
  damage boolean not null default false,
  damage_notes text check (char_length(damage_notes) <= 500),
  fuel_added_l numeric(5, 1) check (fuel_added_l >= 0 and fuel_added_l <= 500),
  tyres_changed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists pit_stops_session_id_idx on public.pit_stops(session_id);

-- La ficha tiene que ser de un evento de la misma sesión (y así, del mismo dueño).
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
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists pit_stops_check on public.pit_stops;
create trigger pit_stops_check before insert or update on public.pit_stops
  for each row execute function public.check_pit_stop();

revoke all on function public.check_pit_stop() from public, anon, authenticated;

alter table public.pit_stops enable row level security;

drop policy if exists "pit_stops_owner_all" on public.pit_stops;
create policy "pit_stops_owner_all" on public.pit_stops for all to authenticated
  using (exists (select 1 from public.sessions s where s.id = pit_stops.session_id and s.user_id = (select auth.uid())))
  with check (exists (select 1 from public.sessions s where s.id = pit_stops.session_id and s.user_id = (select auth.uid())));

revoke all on public.pit_stops from anon;
revoke truncate, references, trigger on public.pit_stops from authenticated;
