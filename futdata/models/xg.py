"""xG de PitchAPI a partir de la geometría y el contexto previo al golpeo."""
from __future__ import annotations

import json
from datetime import datetime, timezone

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import HistGradientBoostingClassifier
from sklearn.inspection import permutation_importance
from sklearn.metrics import brier_score_loss, log_loss, roc_auc_score

from futdata.common import RAW
from futdata.matches import PROCESSED

PITCHAPI = RAW / "pitchapi" / "match"
TRAIN_SEASONS = (2021, 2022, 2023, 2024)
TEST_SEASONS = (2025, 2026)
GOAL_X, GOAL_Y, HALF_GOAL = 105.0, 34.0, 3.66
SHOT_TYPES = {"RightFoot": 0, "LeftFoot": 1, "Header": 2,
              "right_foot": 0, "left_foot": 1, "head": 2}
SITUATIONS = {
    "RegularPlay": "Jugada", "FromCorner": "Córner", "FreeKick": "Falta directa",
    "SetPiece": "Balón parado", "FastBreak": "Contraataque", "ThrowInSetPiece": "Saque de banda",
    "IndividualPlay": "Jugada individual", "Penalty": "Penalti",
}
SITUATION_CODES = {key: i for i, key in enumerate(SITUATIONS)}
FEATURES = ["Distancia", "Ángulo", "Coordenada x", "Coordenada y",
            "Dentro del área", "Golpeo", "Situación", "Minuto"]
CONFIGS = (
    dict(max_leaf_nodes=15, min_samples_leaf=100, max_iter=150, l2_regularization=2.0),
    dict(max_leaf_nodes=31, min_samples_leaf=100, max_iter=180, l2_regularization=3.0),
    dict(max_leaf_nodes=31, min_samples_leaf=250, max_iter=140, l2_regularization=5.0),
)
OUTPUT_COLUMNS = ["shot_id", "match_id", "league", "season", "minute", "x", "y",
                  "goal", "xg_provider", "xg_own"]


def geometry(x, y):
    """Distancia al centro de la portería en metros y ángulo entre postes en radianes."""
    dx, dy = GOAL_X - np.asarray(x, dtype=float), np.asarray(y, dtype=float) - GOAL_Y
    return np.hypot(dx, dy), np.arctan2(2 * HALF_GOAL * np.abs(dx), dx**2 + dy**2 - HALF_GOAL**2)


def load_shots(matches: pd.DataFrame) -> pd.DataFrame:
    """Lee los tiros enlazados con partidos, salvo los marcados como autogol."""
    rows = []
    for match in matches.dropna(subset=["pitchapi_id"]).itertuples(index=False):
        path = PITCHAPI / match.league / str(match.season) / match.pitchapi_id / "shots.json"
        if not path.is_file():
            continue
        data = json.loads(path.read_bytes()).get("data") or {}
        for period in data.get("periods") or []:
            for shot in period.get("shots") or []:
                event = shot.get("event_type")
                if shot.get("is_own_goal") or event == "OwnGoal":
                    continue
                row = {k: shot.get(k) for k in ("minute", "x", "y", "is_inside_box",
                                                "shot_type", "situation")}
                rows.append(dict(row, shot_id=shot["id"], match_id=match.match_id,
                                 league=match.league, season=match.season, goal=event == "Goal",
                                 xg_provider=shot.get("expected_goals")))
    return pd.DataFrame(rows)


def _penalties(shots):
    return shots["situation"].eq("Penalty").fillna(False).to_numpy(dtype=bool)


def _features(shots):
    x, y = shots.x.astype(float), shots.y.astype(float)
    distance, angle = geometry(x, y)
    area = (x >= GOAL_X - 16.5) & ((y - GOAL_Y).abs() <= 20.16)
    if "is_inside_box" in shots:
        area = shots.is_inside_box.where(shots.is_inside_box.notna(), area)
    body = shots["shot_type"] if "shot_type" in shots else shots["body"]
    return pd.DataFrame(dict(zip(FEATURES, [
        distance, angle, x, y, area.astype(float), body.map(SHOT_TYPES).fillna(3),
        shots.situation.map(SITUATION_CODES).fillna(len(SITUATIONS)), shots.minute.astype(float),
    ])), index=shots.index)


def _fit(shots, config):
    penalty = _penalties(shots)
    play = shots.loc[~penalty]
    model = HistGradientBoostingClassifier(
        categorical_features=["Golpeo", "Situación"], early_stopping=False,
        learning_rate=0.07, **config,
    ).fit(_features(play), play.goal)
    return {"model": model, "penalty_xg": float(shots.loc[penalty, "goal"].mean())
            if penalty.any() else None}


def _predict(model, shots):
    penalty = _penalties(shots)
    p = np.empty(len(shots))
    if penalty.any():
        if model["penalty_xg"] is None:
            raise ValueError("El entrenamiento debe incluir penaltis para poder puntuarlos")
        p[penalty] = model["penalty_xg"]
    if (~penalty).any():
        p[~penalty] = model["model"].predict_proba(_features(shots.loc[~penalty]))[:, 1]
    return p


def predict(shots: pd.DataFrame) -> np.ndarray:
    """Puntúa tiros nuevos con el modelo final y conserva el orden de entrada."""
    return _predict(joblib.load(PROCESSED / "xg_model.joblib"), shots)


def _select_config(shots, validation):
    train, val = shots[shots.season < validation], shots[shots.season == validation]
    scores = [dict(config, logloss=float(log_loss(
        val.goal, _predict(_fit(train, config), val), labels=[False, True],
    ))) for config in CONFIGS]
    best = min(range(len(scores)), key=lambda i: scores[i]["logloss"])
    return CONFIGS[best], scores


def out_of_season(shots: pd.DataFrame, config: dict) -> np.ndarray:
    """Excluye la temporada de cada tiro tanto del ajuste como de la selección."""
    p = np.empty(len(shots))
    for season in sorted(shots.season.unique()):
        held_out = shots.season.eq(season).to_numpy()
        train = shots.loc[~held_out]
        seasonal_config = config
        if season in TRAIN_SEASONS:
            validation = train.loc[train.season.isin(TRAIN_SEASONS), "season"]
            seasonal_config, _ = _select_config(train, validation.max())
        p[held_out] = _predict(_fit(train, seasonal_config), shots.loc[held_out])
    return p


def _metrics(goal, p):
    return {"logloss": float(log_loss(goal, p)), "brier": float(brier_score_loss(goal, p)),
            "auc": float(roc_auc_score(goal, p))}


def _calibration(goal, p):
    buckets = pd.DataFrame({"p": p, "y": goal})
    # El rango resuelve empates en los cortes y conserva diez tramos.
    rank = buckets.p.rank(method="first")
    return (buckets.groupby(pd.qcut(rank, 10), observed=True)
            .agg(p=("p", "mean"), y=("y", "mean"), n=("y", "size"))
            .to_dict("records"))


def _grid(model):
    x = np.linspace(GOAL_X / 2, GOAL_X, 27)
    y = np.arange(0, GOAL_Y * 2 + 1, 2)
    gx, gy = np.meshgrid(x, y)
    shots = pd.DataFrame({"x": gx.ravel(), "y": gy.ravel(), "minute": 45,
                          "shot_type": "RightFoot", "situation": "RegularPlay"})
    return {"x": x.tolist(), "y": y.tolist(), "xg": _predict(model, shots).reshape(gx.shape).tolist()}


def _importance(model, test):
    play = test.loc[~_penalties(test)]
    changes = permutation_importance(model["model"], _features(play), play.goal,
                                     scoring="neg_log_loss", n_repeats=5, random_state=42)
    values = changes.importances_mean * len(play) / len(test)
    return [{"feature": feature, "value": float(value)}
            for feature, value in sorted(zip(FEATURES, values), key=lambda item: -item[1])]


def _report(train, test, model, final, config):
    comparable = test.dropna(subset=["xg_provider"]).copy()
    comparable["xg_own"] = _predict(model, comparable)
    comparable["situation"] = comparable.situation.map(SITUATIONS).fillna("Otra")
    comparable = comparable.reset_index(drop=True)
    goal, own, provider = comparable.goal, comparable.xg_own, comparable.xg_provider
    by_situation = (comparable.groupby("situation")
                    .agg(n=("goal", "size"), goals=("goal", "sum"),
                         xg_own=("xg_own", "sum"), xg_provider=("xg_provider", "sum"))
                    .sort_values("n", ascending=False).reset_index().to_dict("records"))
    return {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "train_seasons": list(TRAIN_SEASONS), "test_seasons": list(TEST_SEASONS),
        "n_train": len(train), "n_test": len(comparable),
        "metrics": {"own": _metrics(goal, own), "provider": _metrics(goal, provider),
                    "goals": int(goal.sum()), "xg_own": float(own.sum()),
                    "xg_provider": float(provider.sum())},
        "calibration": {"own": _calibration(goal, own), "provider": _calibration(goal, provider)},
        "importance": _importance(model, test), "grid": _grid(final),
        "by_situation": by_situation, "config": config,
    }


def run() -> dict:
    """Ajusta el modelo, evalúa el test temporal y escribe las tres salidas."""
    shots = load_shots(pd.read_parquet(PROCESSED / "matches.parquet"))
    train = shots[shots.season.isin(TRAIN_SEASONS)]
    test = shots[shots.season.isin(TEST_SEASONS)]
    config, validation = _select_config(train, TRAIN_SEASONS[-1])
    model, final = _fit(train, config), _fit(shots, config)
    report = _report(train, test, model, final, {
        **config, "learning_rate": 0.07, "validation": validation,
        "penalty_xg_train": model["penalty_xg"], "penalty_xg_final": final["penalty_xg"],
    })
    shots["xg_own"] = out_of_season(shots, config)
    shots[OUTPUT_COLUMNS].to_parquet(PROCESSED / "shots_xg.parquet", index=False)
    joblib.dump(final, PROCESSED / "xg_model.joblib")
    (PROCESSED / "xg_model.json").write_text(json.dumps(report, ensure_ascii=False, allow_nan=False))
    return report


if __name__ == "__main__":
    report = run()
    print(pd.DataFrame(report["metrics"]).loc[["logloss", "brier", "auc"], ["own", "provider"]])
