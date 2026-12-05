-- Presión objetivo en caliente de la sesión (p. ej. 0,95 bar). La ficha de boxes
-- compara con ella cada rueda y dice cuánto subir o bajar en frío.
-- Columnas nuevas y opcionales: lo que ya hay no cambia.
alter table public.sessions
  add column if not exists target_pressure numeric(5, 2),
  add column if not exists target_pressure_unit text;

alter table public.sessions
  add constraint sessions_target_pressure_rng
    check (target_pressure is null or target_pressure between 0 and 100),
  add constraint sessions_target_pressure_unit_chk
    check (target_pressure_unit is null or target_pressure_unit in ('bar', 'psi')),
  -- Las dos van juntas: un número sin unidad no se puede comparar.
  add constraint sessions_target_pressure_pair
    check ((target_pressure is null) = (target_pressure_unit is null));
