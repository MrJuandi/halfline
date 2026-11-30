"""Proyección de temporada con Dixon-Coles: python -m futdata.models.simulate."""
from __future__ import annotations

import json
from itertools import permutations

import numpy as np
import pandas as pd
from scipy.stats import poisson

from futdata.common import current_season, utcnow, write_raw
from futdata.matches import PROCESSED
from futdata.models import data, goals, ratings

DC_MODEL = "Dixon-Coles xG/goles"
N_SIMS = 10_000
TARGET = PROCESSED / "season_sim.json"
GOALS = np.arange(goals.MAX_GOALS + 1)


def score_matrix(lam_home, lam_away, rho: float) -> np.ndarray:
    """Probabilidad del marcador 0–10 por lado, con la corrección de Dixon-Coles."""
    lh, la = np.asarray(lam_home), np.asarray(lam_away)
    ph = poisson.pmf(GOALS, lh[..., None])
    pa = poisson.pmf(GOALS, la[..., None])
    matrix = ph[..., :, None] * pa[..., None, :]
    matrix[..., 0, 0] *= 1 - lh * la * rho
    matrix[..., 0, 1] *= 1 + lh * rho
    matrix[..., 1, 0] *= 1 + la * rho
    matrix[..., 1, 1] *= 1 - rho
    # Tasas extremas pueden salir del rango admisible de rho.
    np.maximum(matrix, 0, out=matrix)
    return matrix / matrix.sum(axis=(-1, -2), keepdims=True)


def scorelines(lam_home: float, lam_away: float, rho: float) -> dict:
    """Marcadores más probables y matriz visible, calculados antes del recorte."""
    matrix = score_matrix(lam_home, lam_away, rho)
    top = np.argsort(-matrix, axis=None, kind="stable")[:3]
    return {
        "lam_home": float(lam_home), "lam_away": float(lam_away),
        "matrix": matrix[:6, :6].tolist(),
        "over25": float(matrix[GOALS[:, None] + GOALS[None, :] > 2.5].sum()),
        "btts": float(matrix[1:, 1:].sum()),
        "top": [{"score": f"{h}-{a}", "p": float(matrix[h, a])}
                for h, a in zip(*np.unravel_index(top, matrix.shape))],
    }


def season_teams(played: pd.DataFrame) -> list[str]:
    return sorted(set(played.home) | set(played.away))


def remaining_fixtures(played: pd.DataFrame) -> list[tuple[str, str]]:
    played_pairs = set(zip(played.home, played.away))
    return [pair for pair in permutations(season_teams(played), 2) if pair not in played_pairs]


def forecast_lambdas(history: pd.DataFrame, league: str, season: int, fixtures: list[tuple[str, str]],
                     params: dict, cutoff: pd.Timestamp) -> np.ndarray:
    """Ajusta una vez por liga con los partidos anteriores a la fecha de corte."""
    if not fixtures:
        return np.empty((0, 2))
    train = history[(history.league == league) & (history.kickoff < cutoff)].copy()
    target = pd.DataFrame(fixtures, columns=["home", "away"]).assign(league=league, season=season, kickoff=cutoff)
    new = ratings._newcomers(pd.concat([train, target], ignore_index=True))
    for frame in (train, target):
        for side in ("home", "away"):
            frame[f"new_{side}"] = [float(key in new) for key in zip(frame.league, frame.season, frame[side])]
    return goals._fit_predict(train, target, **{k: params[k] for k in ("goal_weight", "half_life", "alpha")})


def zones(league: str, n_teams: int) -> list[dict]:
    """Puestos de título, Champions, descenso directo y promoción."""
    n_rel = 2 if league in {"D1", "F1"} else 3
    out = [{"key": "title", "label": "Campeón", "from": 1, "to": 1},
           {"key": "ucl", "label": "Champions", "from": 1, "to": 3 if league == "F1" else 4},
           {"key": "rel", "label": "Descenso directo", "from": n_teams - n_rel + 1, "to": n_teams}]
    if league in {"D1", "F1"}:
        out.append({"key": "playoff", "label": "Promoción", "from": 16, "to": 16})
    return out


def simulate_league(played: pd.DataFrame, fixtures: list[tuple[str, str]], lambdas: np.ndarray,
                    rho: float, n_sims: int = N_SIMS, seed: int = 0) -> dict:
    """Completa los partidos pendientes y clasifica todas las simulaciones en paralelo."""
    league, season = played.iloc[0][["league", "season"]]
    teams = season_teams(played)
    index = {team: i for i, team in enumerate(teams)}
    points_now = np.zeros(len(teams), dtype=int)
    played_now = np.zeros_like(points_now)
    gd_now = np.zeros_like(points_now)
    gf_now = np.zeros_like(points_now)
    for m in played.itertuples():
        h, a = index[m.home], index[m.away]
        hg, ag = int(m.home_goals), int(m.away_goals)
        played_now[[h, a]] += 1
        points_now[[h, a]] += (3, 0) if hg > ag else (0, 3) if hg < ag else (1, 1)
        gd_now[[h, a]] += (hg - ag, ag - hg)
        gf_now[[h, a]] += (hg, ag)

    points, gd, gf = (np.tile(arr, (n_sims, 1)) for arr in (points_now, gd_now, gf_now))
    rng = np.random.default_rng(seed)
    size = len(GOALS)
    matrices = score_matrix(lambdas[:, 0], lambdas[:, 1], rho).reshape(len(fixtures), size * size)
    for (home, away), probabilities in zip(fixtures, matrices, strict=True):
        h, a = index[home], index[away]
        hg, ag = np.divmod(rng.choice(size * size, size=n_sims, p=probabilities), size)
        draw = hg == ag
        points[:, h] += 3 * (hg > ag) + draw
        points[:, a] += 3 * (ag > hg) + draw
        gd[:, h] += hg - ag
        gd[:, a] += ag - hg
        gf[:, h] += hg
        gf[:, a] += ag

    # Sorteo reproducible si los tres criterios coinciden.
    order = np.lexsort((rng.random(points.shape), -gf, -gd, -points), axis=1)
    positions = np.stack([np.bincount(col, minlength=len(teams)) for col in order.T], axis=1) / n_sims
    p10, p90 = np.percentile(points, [10, 90], axis=0, method="inverted_cdf")
    league_zones = zones(league, len(teams))
    out = [{"team": team, "points_now": int(points_now[i]), "played": int(played_now[i]),
            "xpts_final": float(points[:, i].mean()), "points_p10": int(p10[i]), "points_p90": int(p90[i]),
            "p": {z["key"]: float(positions[i, max(0, z["from"] - 1):z["to"]].sum()) for z in league_zones},
            "positions": positions[i].tolist()} for i, team in enumerate(teams)]
    return {"season": int(season), "played": len(played), "remaining": len(fixtures), "zones": league_zones,
            "teams": sorted(out, key=lambda row: -row["xpts_final"])}


def run() -> dict:
    params = json.loads((PROCESSED / "model_report.json").read_bytes())["elegidos"][DC_MODEL]
    generated = utcnow()
    cutoff = pd.Timestamp(generated)
    history = data.load().loc[lambda df: df.kickoff < cutoff]
    season = current_season(cutoff.date())
    leagues = {}
    for league, played in history[history.season == season].groupby("league"):
        fixtures = remaining_fixtures(played)
        lambdas = forecast_lambdas(history, league, season, fixtures, params, cutoff)
        leagues[league] = simulate_league(played, fixtures, lambdas, params["rho"])
    result = {"generated_at": generated, "n_sims": N_SIMS, "leagues": leagues}
    write_raw(TARGET, json.dumps(result, ensure_ascii=False).encode())
    return result


if __name__ == "__main__":
    result = run()
    print(f"{TARGET}: {len(result['leagues'])} ligas, {result['n_sims']} simulaciones")
