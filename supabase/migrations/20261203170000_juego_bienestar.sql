-- Juego /juego-bienestar ("Operación Tanque Lleno"): partidas de invitados y registrados, con UTM y respuestas.
-- Lo escribe la edge function juego-bienestar (service role); el admin solo lee.

-- 1. Token del lead: el sitio lo guarda al registrarse para que el juego sepa a quién enviarle el diagnóstico
--    sin guardar el correo en el navegador.
alter table public.blog_subscribers
  add column if not exists lead_token uuid not null default gen_random_uuid();
create unique index if not exists blog_subscribers_lead_token_idx on public.blog_subscribers (lead_token);

-- 2. Nuevo tipo de evento del suscriptor: resultado del juego.
alter table public.blog_subscriber_events drop constraint if exists blog_subscriber_events_type_check;
alter table public.blog_subscriber_events add constraint blog_subscriber_events_type_check
  check (type in ('signup', 'verified', 'open', 'click', 'return_visit', 'unsubscribe', 'game_result'));

-- 3. Partidas.
create table if not exists public.juego_partidas (
  id                    uuid primary key default gen_random_uuid(),
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  -- De dónde llegó
  utm_source            text,
  utm_medium            text,
  utm_campaign          text,
  utm_term              text,
  utm_content           text,
  referrer              text,
  user_agent            text,
  ip_hash               text,                          -- sha-256 de la IP, solo para limitar abusos
  -- Cómo jugó: [{caso, letra, costo, delta, calidad, pilar}] en orden
  respuestas            jsonb not null default '[]'::jsonb,
  billetera             integer not null default 100,
  salud                 integer not null default 80,
  estado_final          text check (estado_final in ('best', 'ana', 'pablo')),
  completed_at          timestamptz,
  -- Quién es
  subscriber_id         uuid references public.blog_subscribers (id) on delete set null,
  registrado_al_iniciar boolean not null default false,   -- ya era suscriptor al empezar
  registrado_en_juego   boolean not null default false,   -- se registró en el modal para ver resultados
  email_enviado_at      timestamptz,
  email_error           text
);
create index if not exists juego_partidas_created_idx on public.juego_partidas (created_at desc);
create index if not exists juego_partidas_subscriber_idx on public.juego_partidas (subscriber_id);
create index if not exists juego_partidas_ip_idx on public.juego_partidas (ip_hash, created_at desc);

alter table public.juego_partidas enable row level security;
drop policy if exists "Admins leen partidas" on public.juego_partidas;
create policy "Admins leen partidas" on public.juego_partidas for select to authenticated using (public.is_admin());
grant select on public.juego_partidas to authenticated;
