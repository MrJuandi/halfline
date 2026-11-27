"""Pruebas del recuento de eventos y la validación temporal del modelo en directo."""
import json

import numpy as np
import pandas as pd
import pytest

from futdata.models import live


def _event(kind, minute, team, **extra):
    return dict(event_type=kind, minute=minute, team_id=team, **extra)


@pytest.fixture
def archive(tmp_path, monkeypatch):
    monkeypatch.setattr(live, "PROCESSED", tmp_path)
    monkeypatch.setattr(live, "PITCHAPI", tmp_path / "pitchapi")
    matches, priors = [], []
    for season in range(2022, 2025):
        for n, score in enumerate(((2, 0), (1, 1), (0, 1))):
            match_id = f"{season}-{n}"
            folder = live.PITCHAPI / "SP1" / str(season) / match_id
            folder.mkdir(parents=True)
            meta = {"home_team": {"id": "home"}, "away_team": {"id": "away"}}
            events = ([_event("goal", 22 + j * 12, "home") for j in range(score[0])]
                      + [_event("goal", 62, "away") for _ in range(score[1])])
            (folder / "match.json").write_text(json.dumps({"data": meta}))
            (folder / "events.json").write_text(json.dumps({"data": {"events": events}}))
            matches.append(dict(match_id=match_id, league="SP1", season=season, pitchapi_id=folder.name,
                                home_goals=score[0], away_goals=score[1]))
            p = np.roll([0.54, 0.28, 0.18], n)
            priors.append(dict(zip([f"Elo + plantilla|{col}" for col in live.PROBS], p), match_id=match_id))
    matches, priors = pd.DataFrame(matches), pd.DataFrame(priors)
    matches.to_parquet(tmp_path / "matches.parquet")
    priors.to_parquet(tmp_path / "model_predictions.parquet")
    return matches, priors


def test_match_states_credits_own_goal_and_caps_added_time():
    events = [_event("redcard", 22, "away"), _event("goal", 45, "home", minute_added=3),
              _event("goal", 90, "home", is_own_goal=True, minute_added=5)]
    states = live.match_states(events, "home", "away", (2, 0))
    assert len(states) == 91
    assert states.loc[0, "home_goals"] == 0
    assert states.loc[21, "away_reds"] == 0
    assert states.loc[22, "away_reds"] == 1
    assert states.loc[44, "home_goals"] == 0
    assert states.loc[45, "home_goals"] == 1
    assert states.loc[89, "home_goals"] == 1
    assert states.loc[90, "home_goals"] == 2
    assert live.match_states(events, "home", "away", (1, 0)) is None


def test_expanding_uses_prior_and_previous_seasons(archive, monkeypatch):
    states = live.load_states(*archive)
    fit = live.fit
    years = []

    def record(train):
        years.append(set(train.season))
        return fit(train)

    monkeypatch.setattr(live, "fit", record)
    prediction, model = live.expanding(states)
    assert years == [{2022}, {2022, 2023}]
    opening = prediction[prediction.minute == 0]
    np.testing.assert_array_equal(opening[live.PROBS].to_numpy(), opening[live.PRIOR].to_numpy())
    final = prediction.iloc[:3].copy().assign(minute=90, home_goals=[1, 0, 0], away_goals=[0, 0, 1])
    p = live.probabilities(model, final)
    assert (p.diagonal() > 0.9).all()
    np.testing.assert_allclose(prediction[live.PROBS].sum(axis=1), 1)


def test_live_report_and_parquet(archive, tmp_path):
    report = live.run()
    assert report == json.loads((tmp_path / "live_model.json").read_text())
    assert report.keys() == {"generated_at", "n_matches", "seasons", "by_minute", "coefficients"}
    assert report["seasons"] == [2023, 2024]
    assert report["n_matches"] == 6
    assert [row["minute"] for row in report["by_minute"]] == list(range(0, 91, 5))
    assert all(row.keys() == {"minute", "logloss_live", "logloss_pre", "n"} for row in report["by_minute"])
    assert all(row.keys() == {"feature", "home", "away"} for row in report["coefficients"])
    assert report["by_minute"][0]["logloss_live"] == report["by_minute"][0]["logloss_pre"]
    parquet = pd.read_parquet(tmp_path / "live_probs.parquet")
    assert parquet.columns.tolist() == ["match_id", "minute", *live.PROBS]
    assert (parquet.groupby("match_id").minute.nunique() == 91).all()
