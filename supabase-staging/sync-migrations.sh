#!/bin/sh
# Enlaza las migraciones del proyecto en supabase-staging/supabase/migrations.
# El repo tiene dos archivos con la versión 00000000000006 (producción los aplicó a mano); para que
# `supabase db reset` funcione en staging, el de is_html se enlaza como versión 00000000000007.
set -e
cd "$(dirname "$0")/supabase"
rm -rf migrations && mkdir migrations
for f in ../../supabase/migrations/*.sql; do
  b=$(basename "$f")
  case "$b" in
    00000000000006_add_is_html_to_blog_posts.sql) ln -s "../$f" "migrations/00000000000007_add_is_html_to_blog_posts.sql" ;;
    *) ln -s "../$f" "migrations/$b" ;;
  esac
done
ls migrations | wc -l
