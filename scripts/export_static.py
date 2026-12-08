"""Exporta las respuestas de la API a JSON estáticos para publicar la web sin servidor (GitHub Pages).

Cada URL que pide el frontend se guarda en un fichero cuya ruta sale de static_path(); web/src/lib/api.ts
(staticUrl) hace la misma traducción cuando se compila con VITE_STATIC=1. Si se cambia una, hay que cambiar la otra.

Uso:  python scripts/export_static.py <carpeta de salida> [--base /halfline/]
"""
from __future__ import annotations

import argparse
import json
import shutil
import sys
import time
from pathlib import Path
from urllib.parse import parse_qsl, unquote, urlencode, urlsplit

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from futdata.api import CREST_DIR, app  # noqa: E402


def static_path(url: str) -> str:
    """/api/teams/E0/Arsenal?season=2025 -> api/teams/E0/Arsenal/season-2025.json"""
    parts = urlsplit(url)
    segments = [unquote(s) for s in parts.path.split("/") if s]
    query = "_".join(f"{k}-{v}" for k, v in sorted(parse_qsl(parts.query)))
    return "/".join(segments) + f"/{query or 'index'}.json"


def q(path: str, **params) -> str:
    params = {k: v for k, v in params.items() if v is not None}
    return f"{path}?{urlencode(params)}" if params else path


class Exporter:
    def __init__(self, out: Path, base: str):
        self.out, self.base = out, base
        self.client = app.test_client()
        self.done: set[str] = set()
        self.bytes = 0
        self.missing = 0

    def get(self, url: str):
        """Pide la URL, guarda la respuesta si es 200 y la devuelve (None si no existe)."""
        key = static_path(url)
        response = self.client.get(url)
        if response.status_code == 404:
            self.missing += 1
            return None
        if response.status_code != 200:
            raise RuntimeError(f"{url}: {response.status_code} {response.data[:200]!r}")
        data = response.get_json()
        if key not in self.done:
            self.done.add(key)
            if url == "/api/meta":
                for info in data["teams"].values():
                    if info.get("crest"):
                        info["crest"] = self.base + info["crest"].lstrip("/")
            body = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
            path = self.out / key
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(body, encoding="utf-8")
            self.bytes += len(body.encode())
        return data

    def step(self, label: str, urls):
        t = time.time()
        n = len(self.done)
        for url in urls:
            self.get(url)
        print(f"{label:<12} {len(self.done) - n:>6} ficheros  {time.time() - t:6.1f}s", flush=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("out", type=Path)
    parser.add_argument("--base", default="/", help="ruta base de la web publicada, p. ej. /halfline/")
    args = parser.parse_args()
    base = "/" + args.base.strip("/") + "/" if args.base.strip("/") else "/"

    if args.out.exists():
        shutil.rmtree(args.out)
    ex = Exporter(args.out, base)

    meta = ex.get("/api/meta")
    teams = ex.get("/api/teams")
    leagues = {l["code"]: l["seasons"] for l in meta["leagues"]}
    seasons = sorted({s for ss in leagues.values() for s in ss})
    current = meta["leagues"][0]["seasons"][-1]

    ex.step("generales", ["/api/markets", "/api/model", "/api/model/explain", "/api/styles", q("/api/upcoming", days=21)])
    ex.step("ligas", [u for lg, ss in leagues.items() for u in
                      [f"/api/leagues/{lg}/projection", *(q(f"/api/leagues/{lg}/table", season=s) for s in ss)]])

    lists = [q("/api/matches", limit=80), q("/api/matches", season=current, limit=60),
             q("/api/matches", season=current, limit=400)]
    for s in seasons:
        lists.append(q("/api/matches", season=s))
        lists += [q("/api/matches", league=lg, season=s) for lg, ss in leagues.items() if s in ss]
    ex.step("listas", lists)

    match_ids = {m["match_id"] for s in seasons for m in ex.get(q("/api/matches", season=s))}
    for m in ex.get(q("/api/upcoming", days=21)) or []:
        if m.get("match_id"):
            match_ids.add(m["match_id"])
    ex.step("partidos", (f"/api/matches/{mid}" for mid in sorted(match_ids)))

    team_urls = []
    for t in teams:
        path = f"/api/teams/{t['league']}/{t['team']}"
        team_urls.append(path)
        team_urls += [q(path, season=s) for s in t["seasons"]]
        team_urls += [q(f"/api/analysis/{t['league']}/{t['team']}", season=s) for s in t["seasons"]]
    ex.step("equipos", team_urls)

    player_ids: set[str] = set()
    maps = []
    for s in ["now", *seasons]:
        for lg in [None, *leagues]:
            data = ex.get(q("/api/players", season=s, league=lg))
            maps.append(1)
            if data:
                player_ids.update(p["player_id"] for p in data["players"])
    print(f"{'mapas':<12} {len(maps):>6} peticiones")

    profile_urls = []
    for pid in sorted(player_ids):
        profile = ex.get(f"/api/players/{pid}")
        if not profile:
            continue
        options = [*profile["seasons"], *(["now"] if profile["has_now"] else [])]
        profile_urls += [q(f"/api/players/{pid}", season=s) for s in options]
    ex.step("jugadores", profile_urls)

    crests = args.out / "api" / "crests"
    shutil.copytree(CREST_DIR, crests)
    print(f"\n{len(ex.done)} ficheros JSON, {ex.bytes / 1e6:.0f} MB; escudos en {crests}; 404 omitidos: {ex.missing}")


if __name__ == "__main__":
    main()
