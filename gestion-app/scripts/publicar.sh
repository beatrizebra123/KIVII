#!/usr/bin/env bash
# Compila la app y la copia en la carpeta gestionydeberes/ de la rama main, que
# es la que sirve GitHub Pages en kiviiapp.com. No toca nada más de la web.
set -euo pipefail
app="$(cd "$(dirname "$0")/.." && pwd)"
site="$(mktemp -d)/web"
cd "$app"
npx next build
if grep -rqE '127\.0\.0\.1:54321|sb_secret_[A-Za-z0-9]{8}' out; then
  echo 'La compilación apunta a Supabase local o contiene una clave secreta. No se publica.' >&2
  exit 1
fi
git fetch origin main
git worktree add --detach "$site" origin/main
trap 'git worktree remove --force "$site"' EXIT
rm -rf "$site/gestionydeberes"
cp -r out "$site/gestionydeberes"
touch "$site/.nojekyll" # Sin esto GitHub Pages ignora la carpeta _next
cd "$site"
git add .nojekyll gestionydeberes
git diff --cached --quiet && { echo 'Nada que publicar.'; exit 0; }
git commit -m "Publica la gestión interna en /gestionydeberes"
git push origin HEAD:main
