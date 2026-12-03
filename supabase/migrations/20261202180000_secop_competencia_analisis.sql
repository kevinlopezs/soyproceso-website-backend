-- Licitaciones: competencia (procesos culminados con sus ofertas) y análisis con IA de los documentos.
-- Lo escriben las edge functions secop-sync y secop-analizar (service role); el admin solo lee.

-- 1. Categorías nuevas (talento humano).
alter table public.secop_procesos drop constraint if exists secop_procesos_categoria_check;
alter table public.secop_procesos add constraint secop_procesos_categoria_check
  check (categoria in ('bateria','intervencion','vigilancia','convivencia','pap','clima','capacitacion','bienestar','formacion','otro'));

-- 2. Competencia: procesos que ya culminaron, quién ofertó y quién ganó.
alter table public.secop_procesos
  add column if not exists es_competencia boolean not null default false,   -- culminado, solo para estudiar la competencia
  add column if not exists codigo_proveedor_adjudicado text,
  add column if not exists total_oferentes integer not null default 0,
  add column if not exists menor_oferta numeric,
  add column if not exists total_documentos integer not null default 0,
  add column if not exists ofertas_sincronizadas_at timestamptz;

create index if not exists secop_procesos_competencia_idx on public.secop_procesos (es_competencia, fecha_publicacion desc);

create table if not exists public.secop_ofertas (
  id_proceso           text not null references public.secop_procesos (id_proceso) on delete cascade,
  identificador_oferta text not null,                 -- CO1.RPL.xxxx
  referencia_oferta    text,
  proveedor            text,
  nit_proveedor        text,
  codigo_proveedor     text,
  valor                numeric,                       -- 0 = oferta sin precio
  moneda               text,
  fecha_registro       timestamptz,                   -- cuándo se creó la oferta
  creado               timestamptz not null default now(),
  primary key (id_proceso, identificador_oferta)
);
create index if not exists secop_ofertas_nit_idx on public.secop_ofertas (nit_proveedor);

alter table public.secop_ofertas enable row level security;
drop policy if exists "Admins leen ofertas" on public.secop_ofertas;
create policy "Admins leen ofertas" on public.secop_ofertas for select to authenticated using (public.is_admin());
grant select on public.secop_ofertas to authenticated;

-- Recalcula oferentes, menor oferta y documentos por proceso (solo escribe lo que cambió).
create or replace function public.secop_recalcular_competencia()
returns void
language sql
security definer
set search_path = public
as $$
  update public.secop_procesos p
  set total_oferentes = c.total,
      menor_oferta = c.menor,
      total_documentos = c.docs
  from (
    select p2.id_proceso,
           (select count(distinct coalesce(o.nit_proveedor, o.proveedor)) from public.secop_ofertas o where o.id_proceso = p2.id_proceso)::int as total,
           (select min(o.valor) from public.secop_ofertas o where o.id_proceso = p2.id_proceso and o.valor > 0) as menor,
           (select count(*) from public.secop_documentos d where d.id_proceso = p2.id_proceso)::int as docs
    from public.secop_procesos p2
  ) c
  where c.id_proceso = p.id_proceso
    and (p.total_oferentes is distinct from c.total
      or p.menor_oferta is distinct from c.menor
      or p.total_documentos is distinct from c.docs);
$$;
revoke all on function public.secop_recalcular_competencia() from public, anon, authenticated;

-- 3. Análisis con IA de todos los documentos de un proceso.
create table if not exists public.secop_analisis (
  id                uuid primary key default gen_random_uuid(),
  id_proceso        text not null references public.secop_procesos (id_proceso) on delete cascade,
  modo              text not null default 'oportunidad' check (modo in ('oportunidad','competencia')),
  estado            text not null default 'pendiente' check (estado in ('pendiente','procesando','listo','error')),
  total_documentos  integer not null default 0,
  documentos_hechos integer not null default 0,
  documento_actual  text,
  bloqueado_hasta   timestamptz,                      -- evita que dos llamadas procesen a la vez
  resultado         jsonb,                            -- síntesis final
  error             text,
  modelo            text,
  tokens_entrada    integer not null default 0,
  tokens_salida     integer not null default 0,
  costo_usd         numeric(10, 4) not null default 0,
  created_by        uuid references auth.users (id) on delete set null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index if not exists secop_analisis_proceso_idx on public.secop_analisis (id_proceso, modo, created_at desc);

-- Un documento (o un archivo dentro de un .zip) por fila, con su resumen.
create table if not exists public.secop_analisis_docs (
  id           bigint generated always as identity primary key,
  analisis_id  uuid not null references public.secop_analisis (id) on delete cascade,
  id_documento text not null,
  nombre       text not null,
  url_origen   text,
  storage_path text,
  estado       text not null default 'pendiente' check (estado in ('pendiente','ok','omitido','error')),
  resumen      jsonb,
  detalle      text,
  created_at   timestamptz not null default now()
);
create index if not exists secop_analisis_docs_analisis_idx on public.secop_analisis_docs (analisis_id, id);

alter table public.secop_analisis enable row level security;
alter table public.secop_analisis_docs enable row level security;
drop policy if exists "Admins leen analisis" on public.secop_analisis;
create policy "Admins leen analisis" on public.secop_analisis for select to authenticated using (public.is_admin());
drop policy if exists "Admins leen analisis docs" on public.secop_analisis_docs;
create policy "Admins leen analisis docs" on public.secop_analisis_docs for select to authenticated using (public.is_admin());
grant select on public.secop_analisis, public.secop_analisis_docs to authenticated;
