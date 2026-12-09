-- Pendência passa a poder apontar para um local da obra (pavimento, subsolo, etc.),
-- usando a mesma tabela `locations` que o diário e o planejamento já usam.
-- Coluna opcional: pendências antigas continuam valendo sem local.
-- Mudança só aditiva: não altera nem apaga nenhum dado existente.
alter table public.issues
  add column if not exists location_id uuid references public.locations(id) on delete set null;

create index if not exists issues_location_id_idx on public.issues (location_id);

comment on column public.issues.location_id is
  'Local da obra a que a pendência se refere (pavimento, subsolo...). Opcional.';
