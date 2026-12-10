-- 1) Vueltas de salida y de entrada: al iniciar el crono la primera vuelta es de
--    salida (out); al pulsar Box (Pit In) la vuelta en curso se cierra como de
--    entrada (in). Una vuelta que es las dos cosas (sale y entra sin pasar por
--    meta lanzado) es «inout». No cuentan para la mejor vuelta ni la media.
-- 2) La ficha de boxes dice si el coche vuelve a salir (rejoins).
-- 3) Biblioteca de circuitos: los de cada usuario y los generales (user_id
--    null, para todos; empezamos con Calafat). Se comparten con un enlace.
-- 4) Cada sesión puede apuntar a un circuito de la biblioteca y al box de ese día.
-- Todo es nuevo y opcional: lo que ya hay no cambia.

-- ----------------------------------------------------------------------------
-- 1. Tipo de vuelta
-- ----------------------------------------------------------------------------
alter table public.laps
  add column if not exists lap_kind text not null default 'normal'
    check (lap_kind in ('normal', 'out', 'in', 'inout'));

-- record_lap y update_lap aceptan el tipo. Se recrean con el parámetro nuevo al
-- final y con valor por defecto: las versiones anteriores de la app siguen igual.
drop function if exists public.record_lap(uuid, uuid, integer, integer, public.track_state, text, integer[]);
create or replace function public.record_lap(
  p_id uuid,
  p_session_id uuid,
  p_lap_time_ms integer,
  p_total_time_ms integer,
  p_track_state public.track_state default 'Green Flag'::public.track_state,
  p_notes text default null,
  p_sectors integer[] default null,
  p_lap_kind text default 'normal'
)
returns public.laps
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_lap public.laps;
  v_number integer;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_session_id::text, 0));

  select * into v_lap from public.laps where id = p_id;
  if found then
    return v_lap;
  end if;

  select coalesce(max(lap_number), 0) + 1 into v_number
  from public.laps where session_id = p_session_id;

  insert into public.laps (id, session_id, lap_number, lap_time_ms, total_time_ms, track_state, notes, lap_kind)
  values (p_id, p_session_id, v_number, p_lap_time_ms, p_total_time_ms, p_track_state, p_notes, coalesce(p_lap_kind, 'normal'))
  returning * into v_lap;

  if p_sectors is not null and cardinality(p_sectors) > 0 then
    insert into public.lap_sectors (lap_id, sector_number, time_ms)
    select v_lap.id, u.ord::integer, u.t
    from unnest(p_sectors) with ordinality as u(t, ord);
  end if;

  return v_lap;
end;
$$;
revoke all on function public.record_lap(uuid, uuid, integer, integer, public.track_state, text, integer[], text) from public, anon;
grant execute on function public.record_lap(uuid, uuid, integer, integer, public.track_state, text, integer[], text) to authenticated;

drop function if exists public.update_lap(uuid, integer, public.track_state, text, integer[]);
create or replace function public.update_lap(
  p_lap_id uuid,
  p_lap_time_ms integer,
  p_track_state public.track_state,
  p_notes text default null,
  p_sectors integer[] default null,
  p_lap_kind text default null
)
returns public.laps
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_old public.laps;
  v_new public.laps;
  v_delta integer;
begin
  select * into v_old from public.laps where id = p_lap_id for update;
  if not found then
    raise exception 'Vuelta no encontrada' using errcode = 'P0002';
  end if;

  v_delta := p_lap_time_ms - v_old.lap_time_ms;

  -- Sin tipo (versiones anteriores de la app) se queda el que tenía.
  update public.laps
  set lap_time_ms = p_lap_time_ms, track_state = p_track_state, notes = p_notes,
      lap_kind = coalesce(p_lap_kind, lap_kind)
  where id = p_lap_id
  returning * into v_new;

  if v_delta <> 0 then
    update public.laps
    set total_time_ms = total_time_ms + v_delta
    where session_id = v_old.session_id and lap_number >= v_old.lap_number;

    update public.events
    set elapsed_ms = elapsed_ms + v_delta
    where session_id = v_old.session_id and elapsed_ms > v_old.total_time_ms;
  end if;

  if p_sectors is not null then
    delete from public.lap_sectors where lap_id = p_lap_id;
    if cardinality(p_sectors) > 0 then
      insert into public.lap_sectors (lap_id, sector_number, time_ms)
      select p_lap_id, u.ord::integer, u.t
      from unnest(p_sectors) with ordinality as u(t, ord);
    end if;
  end if;

  select * into v_new from public.laps where id = p_lap_id;
  return v_new;
end;
$$;
revoke all on function public.update_lap(uuid, integer, public.track_state, text, integer[], text) from public, anon;
grant execute on function public.update_lap(uuid, integer, public.track_state, text, integer[], text) to authenticated;

-- ----------------------------------------------------------------------------
-- 2. ¿Vuelve a salir? (null = no se dijo)
-- ----------------------------------------------------------------------------
alter table public.pit_stops add column if not exists rejoins boolean;

-- ----------------------------------------------------------------------------
-- 3. Biblioteca de circuitos
-- ----------------------------------------------------------------------------
create table if not exists public.circuits (
  id uuid primary key default gen_random_uuid(),
  -- null = circuito general, lo ven todos y nadie lo cambia desde la app.
  user_id uuid references auth.users(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  layout_name text check (char_length(layout_name) <= 120),
  is_variant boolean not null default false,
  location text check (char_length(location) <= 200),
  region text check (char_length(region) <= 120),
  country text check (char_length(country) <= 80),
  track_kind text check (track_kind in ('kart', 'circuit', 'rally', 'offroad', 'oval', 'other')),
  surface text check (surface in ('asphalt', 'dirt', 'gravel', 'mixed', 'other')),
  direction text check (direction in ('clockwise', 'counterclockwise')),
  length_m integer check (length_m between 50 and 100000),
  width_m numeric(4, 1) check (width_m > 0 and width_m <= 50),
  corners_right smallint check (corners_right between 0 and 200),
  corners_left smallint check (corners_left between 0 and 200),
  longest_straight_m integer check (longest_straight_m between 0 and 20000),
  elevation_m integer check (elevation_m between 0 and 5000),
  pit_entry text check (pit_entry in ('before_line', 'after_line')),
  pit_speed_kmh smallint check (pit_speed_kmh between 1 and 300),
  usual_pit_box text check (char_length(usual_pit_box) <= 40),
  sectors_count smallint check (sectors_count between 0 and 10),
  lap_record_ms integer check (lap_record_ms between 1 and 86400000),
  lap_record_holder text check (char_length(lap_record_holder) <= 120),
  noise_limit_db smallint check (noise_limit_db between 40 and 200),
  website text check (char_length(website) <= 300 and website ~* '^https?://'),
  notes text check (char_length(notes) <= 4000),
  -- Enlace para compartir (/c/<token>); null = no compartido.
  share_token text unique check (share_token ~ '^[A-Za-z0-9]{12,32}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists circuits_user_id_idx on public.circuits(user_id);

-- Un circuito no cambia de dueño, hay un límite por usuario y el nombre se recorta.
create or replace function public.check_circuit()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.user_id is distinct from old.user_id then
    raise exception 'Un circuito no puede cambiar de dueño.' using errcode = 'P0001';
  end if;
  if tg_op = 'INSERT' and new.user_id is not null
     and (select count(*) from public.circuits c where c.user_id = new.user_id) >= 300 then
    raise exception 'Máximo 300 circuitos por usuario.' using errcode = 'P0001';
  end if;
  new.name := btrim(new.name);
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists circuits_check on public.circuits;
create trigger circuits_check before insert or update on public.circuits
  for each row execute function public.check_circuit();

revoke all on function public.check_circuit() from public, anon, authenticated;

alter table public.circuits enable row level security;

drop policy if exists "circuits_read_own_and_general" on public.circuits;
create policy "circuits_read_own_and_general" on public.circuits for select to authenticated
  using (user_id is null or user_id = (select auth.uid()));

drop policy if exists "circuits_owner_insert" on public.circuits;
create policy "circuits_owner_insert" on public.circuits for insert to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists "circuits_owner_update" on public.circuits;
create policy "circuits_owner_update" on public.circuits for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "circuits_owner_delete" on public.circuits;
create policy "circuits_owner_delete" on public.circuits for delete to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.circuits from anon;
revoke truncate, references, trigger on public.circuits from authenticated;

-- Circuito compartido: cualquiera con el enlace ve sus datos (sin dueño ni box
-- habitual, que es de cada uno) para añadirlo a su biblioteca.
create or replace function public.get_shared_circuit(p_token text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select to_jsonb(c) - 'id' - 'user_id' - 'share_token' - 'usual_pit_box' - 'created_at' - 'updated_at'
  from public.circuits c
  where p_token ~ '^[A-Za-z0-9]{12,32}$' and c.share_token = p_token;
$$;

revoke all on function public.get_shared_circuit(text) from public;
grant execute on function public.get_shared_circuit(text) to anon, authenticated;

-- Circuito general de ejemplo: Calafat (L'Ametlla de Mar, Tarragona).
-- Datos de circuitcalafat.com y lapmeta.com (diciembre de 2026).
insert into public.circuits (
  id, user_id, name, layout_name, is_variant, location, region, country,
  track_kind, surface, direction, length_m, width_m, corners_right, corners_left,
  longest_straight_m, elevation_m, website, notes
) values (
  '00000000-0000-4000-8000-00000000ca1a', null, 'Circuit de Calafat', 'Trazado completo', false,
  'L''Ametlla de Mar', 'Tarragona (Cataluña)', 'España',
  'circuit', 'asphalt', 'clockwise', 3250, 10, 9, 7,
  600, 15, 'https://circuitcalafat.com',
  'Circuito permanente junto al mar. Inaugurado en 1974 con unos 2,5 km y ampliado en 1990 al trazado actual de 3.250 m. Recta principal de unos 600 m. Desnivel aproximado de 15 m.'
) on conflict (id) do nothing;

-- ----------------------------------------------------------------------------
-- 4. Circuito y box de cada sesión
-- ----------------------------------------------------------------------------
alter table public.sessions
  add column if not exists circuit_id uuid references public.circuits(id) on delete set null,
  add column if not exists pit_box text check (char_length(pit_box) <= 40);

create index if not exists sessions_circuit_id_idx on public.sessions(circuit_id);

-- Solo un circuito general o uno propio del dueño de la sesión.
create or replace function public.check_session_circuit()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.circuit_id is not null and not exists (
    select 1 from public.circuits c
    where c.id = new.circuit_id and (c.user_id is null or c.user_id = new.user_id)
  ) then
    raise exception 'Ese circuito no está en tu biblioteca.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

drop trigger if exists sessions_check_circuit on public.sessions;
create trigger sessions_check_circuit before insert or update of circuit_id on public.sessions
  for each row execute function public.check_session_circuit();

revoke all on function public.check_session_circuit() from public, anon, authenticated;
