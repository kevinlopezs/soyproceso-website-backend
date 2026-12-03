#!/bin/sh
# Copia los datos del juego /juego-bienestar desde el repo del sitio al backend (mismos casos, puntos y textos).
# Uso: npm run juego:sync-datos   (SITIO=/ruta/al/repo/del/sitio para otra ubicación)
set -e
SITIO="${SITIO:-../../soyproceso-website/soyproceso-website}"
ORIGEN="$SITIO/src/components/juego-bienestar/casos.json"
DESTINO="supabase/functions/_shared/juego-bienestar-casos.ts"
{
  echo "// Copia de soyproceso-website/src/components/juego-bienestar/casos.json (el juego y el servidor usan los mismos datos)."
  echo "// No editar a mano: npm run juego:sync-datos"
  printf "export const JUEGO = "
  sed '$ s/$/ as const;/' "$ORIGEN"
} > "$DESTINO"
echo "Actualizado $DESTINO"
