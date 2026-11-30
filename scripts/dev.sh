#!/usr/bin/env bash
# Arranca la API de datos (127.0.0.1:8000) y el frontend (http://localhost:5173).
# Usa el primer Python que tenga las dependencias de la API; HALFLINE_PYTHON lo fuerza.
set -e
cd "$(dirname "$0")/.."

has_deps() {
  "$1" -c 'import sys
from importlib.util import find_spec
mods = ("flask", "requests", "pandas", "pyarrow", "scipy", "sklearn")
sys.exit(any(find_spec(m) is None for m in mods))' 2>/dev/null
}

PY=
for p in ${HALFLINE_PYTHON:+"$HALFLINE_PYTHON"} .venv/bin/python python3 python \
         /opt/anaconda3/bin/python3 "$HOME/anaconda3/bin/python3"; do
  if has_deps "$p"; then PY=$p; break; fi
  if [ -n "$HALFLINE_PYTHON" ]; then break; fi
done
if [ -z "$PY" ]; then
  echo "No hay un Python con las dependencias de la API${HALFLINE_PYTHON:+ (HALFLINE_PYTHON=$HALFLINE_PYTHON)}." >&2
  echo "Instálalas con: python3 -m pip install -r requirements.txt pyarrow" >&2
  exit 1
fi
echo "API con $(command -v "$PY")"

"$PY" -m futdata.api &
API=$!
trap 'kill $API 2>/dev/null' EXIT
npm run dev --prefix web
