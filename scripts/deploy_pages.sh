#!/usr/bin/env bash
# Publica la web en GitHub Pages (https://mrjuandi.github.io/halfline/) como instantánea estática:
# exporta las respuestas de la API a JSON (scripts/export_static.py), compila el frontend con VITE_STATIC=1
# y sube el resultado a la rama gh-pages como un único commit (sustituye al anterior, sin historial).
# Necesita los datos en data/ (los mismos que usa la API en local). HALFLINE_PYTHON fuerza el Python.
# Uso: ./scripts/deploy_pages.sh            compila y publica
#      ./scripts/deploy_pages.sh --dry-run  compila en web/dist sin publicar
set -euo pipefail
cd "$(dirname "$0")/.."
BASE_PATH="${BASE_PATH:-/halfline/}"
REMOTE="$(git remote get-url origin)"

has_deps() {
  "$1" -c 'import sys
from importlib.util import find_spec
mods = ("flask", "pandas", "pyarrow", "scipy", "sklearn")
sys.exit(any(find_spec(m) is None for m in mods))' 2>/dev/null
}
PY=
for p in ${HALFLINE_PYTHON:+"$HALFLINE_PYTHON"} .venv/bin/python python3 python \
         /opt/anaconda3/bin/python3 "$HOME/anaconda3/bin/python3"; do
  if has_deps "$p"; then PY=$p; break; fi
done
[ -n "$PY" ] || { echo "No hay un Python con las dependencias de la API" >&2; exit 1; }
[ -d data/processed ] || { echo "Faltan los datos en data/" >&2; exit 1; }

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

"$PY" scripts/export_static.py "$TMP/site" --base "$BASE_PATH"

[ -d web/node_modules ] || npm ci --prefix web
VITE_STATIC=1 BASE_PATH="$BASE_PATH" npm run build --prefix web
cp -R "$TMP/site/api" web/dist/
cp web/dist/index.html web/dist/404.html   # rutas como /halfline/partidos/... las sirve el router del cliente
touch web/dist/.nojekyll
echo "Web en web/dist ($(du -sh web/dist | cut -f1))"

[ "${1:-}" = --dry-run ] && exit 0

cd web/dist
git init -q -b gh-pages
git add -A
git commit -q -m "Publica Halfline ($(date -u +%F))"
git push -q --force "$REMOTE" gh-pages
rm -rf .git
echo "Publicado en gh-pages. URL: https://mrjuandi.github.io${BASE_PATH}"
