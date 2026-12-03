-- Embudo del juego /juego-bienestar: hasta dónde llega cada visitante.
-- La partida se crea al abrir la página (visita); luego se marca cada paso.
alter table public.juego_partidas
  add column if not exists empezo_at          timestamptz,  -- clic en "Empezar a jugar"
  add column if not exists modal_visto_at     timestamptz,  -- invitado: vio el modal de registro
  add column if not exists registro_pedido_at timestamptz,  -- invitado: pidió el código o abrió Google
  add column if not exists registro_metodo    text check (registro_metodo in ('google', 'email'));

-- Las partidas anteriores se creaban al hacer clic en "Empezar".
update public.juego_partidas set empezo_at = created_at where empezo_at is null;
