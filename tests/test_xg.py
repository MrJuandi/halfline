"""Pruebas de geometría, separación temporal y salidas del xG."""
import json

import numpy as np
import pandas as pd
import pytest

from futdata.models import xg


@pytest.fixture
def archive(tmp_path, monkeypatch):
    monkeypatch.setattr(xg, "PROCESSED", tmp_path)
    monkeypatch.setattr(xg, "PITCHAPI", tmp_path / "pitchapi")
    monkeypatch.setattr(xg, "CONFIGS", (
        dict(max_leaf_nodes=3, min_samples_leaf=2, max_iter=4, l2_regularization=2.0),
        dict(max_leaf_nodes=5, min_samples_leaf=2, max_iter=5, l2_regularization=3.0),
    ))
    matches = []
    for season in range(2021, 2027):
        folder = xg.PITCHAPI / "SP1" / str(season) / f"m{season}"
        folder.mkdir(parents=True)
        matches.append(dict(match_id=str(season), pitchapi_id=folder.name, league="SP1", season=season))
        shots = [
            dict(id=f"{season}-{i}", x=85 + i / 2, y=30 + (i % 4) * 2, minute=i + 1,
                 is_inside_box=i > 7, shot_type="RightFoot",
                 situation="Penalty" if i >= 18 else "RegularPlay",
                 event_type="Goal" if i % 3 == 0 else "Miss",
                 expected_goals=0.05 + i / 30)
            for i in range(20)
        ]
        shots.append(dict(shots[0], id="autogol", is_own_goal=True))
        (folder / "shots.json").write_text(json.dumps({"data": {"periods": [{"shots": shots}]}}))
    matches = pd.DataFrame(matches)
    matches.to_parquet(tmp_path / "matches.parquet")
    return matches


def test_geometry():
    distance, angle = xg.geometry([94, 94, 94, 105], [34, 14, 54, 34])
    np.testing.assert_allclose(distance, [11, np.hypot(11, 20), np.hypot(11, 20), 0])
    assert angle[0] == pytest.approx(2 * np.arctan(3.66 / 11))
    assert angle[1] == pytest.approx(angle[2])
    assert 0 < angle[1] < angle[0]
    assert angle[3] == pytest.approx(np.pi)


def test_out_of_season_excludes_held_out_goals_and_penalties(archive):
    shots = xg.load_shots(archive)
    assert len(shots) == 120
    held_out = shots.season == 2024
    first = xg.out_of_season(shots, xg.CONFIGS[0])
    shots.loc[held_out, "goal"] = ~shots.loc[held_out, "goal"]
    second = xg.out_of_season(shots, xg.CONFIGS[0])
    np.testing.assert_array_equal(first[held_out], second[held_out])
    np.testing.assert_array_equal(first[held_out & xg._penalties(shots)], [0.5, 0.5])


def test_xg_report_and_saved_model(archive, tmp_path):
    report = xg.run()
    assert report == json.loads((tmp_path / "xg_model.json").read_text())
    assert report.keys() == {"generated_at", "train_seasons", "test_seasons", "n_train", "n_test",
                             "metrics", "calibration", "importance", "grid", "by_situation", "config"}
    assert report["train_seasons"] == [2021, 2022, 2023, 2024]
    assert report["test_seasons"] == [2025, 2026]
    assert report["n_train"] == 80
    assert report["n_test"] == 40
    metrics = report["metrics"]
    assert metrics.keys() == {"own", "provider", "goals", "xg_own", "xg_provider"}
    for model in ("own", "provider"):
        assert metrics[model].keys() == {"logloss", "brier", "auc"}
        assert len(report["calibration"][model]) == 10
        assert all(row.keys() == {"p", "y", "n"} for row in report["calibration"][model])
    assert all(row.keys() == {"feature", "value"} for row in report["importance"])
    assert all(row.keys() == {"situation", "n", "goals", "xg_own", "xg_provider"}
               for row in report["by_situation"])
    grid = report["grid"]
    assert grid.keys() == {"x", "y", "xg"}
    assert grid["x"][0] == 52.5 and grid["x"][-1] == 105
    assert grid["y"][0] == 0 and grid["y"][-1] == 68
    assert np.shape(grid["xg"]) == (len(grid["y"]), len(grid["x"]))
    parquet = pd.read_parquet(tmp_path / "shots_xg.parquet")
    assert parquet.columns.tolist() == xg.OUTPUT_COLUMNS
    assert parquet.xg_own.between(0, 1).all()
    shots = pd.DataFrame({"x": [94, 94], "y": [34, 34], "minute": [45, 45],
                          "body": ["right_foot", "right_foot"], "situation": ["Penalty", "RegularPlay"]})
    p = xg.predict(shots)
    assert p.shape == (2,)
    assert p[0] == 0.5
    assert 0 < p[1] < 1
