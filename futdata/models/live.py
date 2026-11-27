"""Probabilidad 1X2 en cada minuto a partir del prior, el marcador y las expulsiones."""
from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import log_loss

from futdata.common import RAW
from futdata.matches import PROCESSED

PITCHAPI = RAW / "pitchapi" / "match"
FIRST_TRAIN = 2022
MINUTES = np.arange(91)
PROBS = ["p_home", "p_draw", "p_away"]
PRIOR = ["prior_home", "prior_draw", "prior_away"]
FEATURES = ["Log-odds local", "Log-odds visitante", "Fracción de tiempo restante",
            "Diferencia de goles", "Diferencia de goles × tiempo transcurrido",
            "Diferencia de goles × log-odds local", "Diferencia de goles × log-odds visitante",
            "Diferencia de rojas", "Diferencia de rojas × tiempo transcurrido",
            "Local por dos goles o más", "Visitante por dos goles o más"]


def _read_payload(path: Path) -> dict:
    return (json.loads(path.read_bytes()).get("data") or {}) if path.is_file() else {}


def match_states(events: list[dict], home_id: str, away_id: str, score: tuple[int, int]):
    """Devuelve 91 estados si el recuento de goles reproduce el marcador final."""
    increments = np.zeros((91, 4), dtype=int)
    sides = {home_id: 0, away_id: 1}
    for event in events:
        kind = event.get("event_type")
        if kind not in {"goal", "redcard"}:
            continue
        side = sides.get(event.get("team_id"))
        minute = event.get("minute")
        if side is None or minute is None:
            return None
        # PitchAPI usa el minuto base: 45+ en el 45 y 90+ en el 90.
        minute = min(90, max(1, int(minute)))
        # En PitchAPI, el equipo del gol es el beneficiario incluso en los autogoles.
        if kind == "redcard":
            side += 2
        increments[minute, side] += 1
    states = increments.cumsum(axis=0)
    if tuple(states[-1, :2]) != score:
        return None
    return pd.DataFrame(states, columns=["home_goals", "away_goals", "home_reds", "away_reds"]).assign(
        minute=MINUTES, result=0 if score[0] > score[1] else 2 if score[0] < score[1] else 1,
    )


def load_states(matches: pd.DataFrame, predictions: pd.DataFrame) -> pd.DataFrame:
    """Lee los eventos de partidos con un prior 1X2 válido y comprueba el resultado."""
    cols = {f"Elo + plantilla|{p}": prior for p, prior in zip(PROBS, PRIOR)}
    priors = predictions[["match_id", *cols]].rename(columns=cols).dropna(subset=PRIOR)
    p = priors[PRIOR]
    priors = priors.loc[p.ge(0).all(axis=1) & np.isclose(p.sum(axis=1), 1)]
    eligible = (matches[matches.season >= FIRST_TRAIN].dropna(subset=["pitchapi_id"])
                .merge(priors, on="match_id", validate="one_to_one"))
    parts = []
    for match in eligible.itertuples(index=False):
        folder = PITCHAPI / match.league / str(match.season) / match.pitchapi_id
        events = _read_payload(folder / "events.json").get("events")
        meta = _read_payload(folder / "match.json")
        home = (meta.get("home_team") or {}).get("id")
        away = (meta.get("away_team") or {}).get("id")
        if events is None or not home or not away:
            continue
        states = match_states(events, home, away, (match.home_goals, match.away_goals))
        if states is not None:
            parts.append(states.assign(match_id=match.match_id, season=match.season,
                                       **{p: getattr(match, p) for p in PRIOR}))
    if not parts:
        raise ValueError("No hay partidos con eventos verificados y prior Elo + plantilla")
    return pd.concat(parts, ignore_index=True)


def _design(states):
    p = states[PRIOR].to_numpy().clip(1e-12, 1)
    home, away = np.log(p[:, 0] / p[:, 1]), np.log(p[:, 2] / p[:, 1])
    elapsed = states.minute.to_numpy() / 90
    goals = (states.home_goals - states.away_goals).to_numpy()
    reds = (states.home_reds - states.away_reds).to_numpy()
    return np.column_stack((home, away, 1 - elapsed, goals, goals * elapsed, goals * home, goals * away,
                            reds, reds * elapsed, goals >= 2, goals <= -2))


def fit(states: pd.DataFrame) -> LogisticRegression:
    """Ajusta una logística multinomial con un estado cada cinco minutos."""
    sampled = states.loc[states.minute % 5 == 0]
    return LogisticRegression(C=1.0, max_iter=1000).fit(_design(sampled), sampled.result)


def probabilities(model: LogisticRegression, states: pd.DataFrame) -> np.ndarray:
    """Ancla el minuto 0 al prior y el minuto 90 al marcador incluido el descuento."""
    p = model.predict_proba(_design(states))
    start = states.minute.eq(0).to_numpy()
    p[start] = states.loc[start, PRIOR].to_numpy()
    final = states.minute.eq(90).to_numpy()
    score = states.loc[final, "home_goals"] - states.loc[final, "away_goals"]
    p[final] = np.eye(3)[np.select([score > 0, score == 0], [0, 1], default=2)]
    return p


def expanding(states: pd.DataFrame) -> tuple[pd.DataFrame, LogisticRegression]:
    """Predice cada temporada con las temporadas anteriores elegibles desde 2022."""
    parts = []
    for season in sorted(states.loc[states.season > FIRST_TRAIN, "season"].unique()):
        train = states[(states.season >= FIRST_TRAIN) & (states.season < season)]
        if train.result.nunique() < 3:
            continue
        model = fit(train)
        test = states.loc[states.season == season].copy()
        test[PROBS] = probabilities(model, test)
        parts.append(test)
    if not parts:
        raise ValueError("No hay temporadas con datos anteriores suficientes para el ajuste 1X2")
    return pd.concat(parts, ignore_index=True), model


def _report(predictions, model):
    by_minute = []
    for minute, rows in predictions[predictions.minute % 5 == 0].groupby("minute"):
        by_minute.append({
            "minute": int(minute), "n": len(rows),
            "logloss_live": float(log_loss(rows.result, rows[PROBS], labels=[0, 1, 2])),
            "logloss_pre": float(log_loss(rows.result, rows[PRIOR], labels=[0, 1, 2])),
        })
    home, away = model.coef_[0] - model.coef_[1], model.coef_[2] - model.coef_[1]
    return {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "n_matches": int(predictions.match_id.nunique()),
        "seasons": sorted(int(s) for s in predictions.season.unique()),
        "by_minute": by_minute,
        "coefficients": [{"feature": f, "home": float(h), "away": float(a)}
                         for f, h, a in zip(FEATURES, home, away)],
    }


def run() -> dict:
    """Evalúa el modelo en ventana creciente y escribe las dos salidas."""
    states = load_states(pd.read_parquet(PROCESSED / "matches.parquet"),
                         pd.read_parquet(PROCESSED / "model_predictions.parquet"))
    predictions, model = expanding(states)
    report = _report(predictions, model)
    predictions[["match_id", "minute", *PROBS]].to_parquet(PROCESSED / "live_probs.parquet", index=False)
    (PROCESSED / "live_model.json").write_text(json.dumps(report, ensure_ascii=False, allow_nan=False))
    return report


if __name__ == "__main__":
    print(pd.DataFrame(run()["by_minute"]).to_string(index=False))
