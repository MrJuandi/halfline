"""Pruebas sintéticas de marcadores y clasificación simulada."""
import numpy as np
import pandas as pd
import pytest

from futdata.models import goals, simulate


def test_scorelines_agrees_with_dixon_coles_before_clipping():
    lh, la, rho = 1.9, 1.2, -0.1
    matrix = simulate.score_matrix(lh, la, rho)
    result = simulate.scorelines(lh, la, rho)
    assert matrix.shape == (11, 11)
    assert matrix.sum() == pytest.approx(1)
    assert np.shape(result["matrix"]) == (6, 6)
    np.testing.assert_allclose(result["matrix"], matrix[:6, :6])
    assert np.asarray(result["matrix"]).sum() < 1
    expected = goals.probs(pd.DataFrame({"lam_home": [lh], "lam_away": [la]}), rho).iloc[0]
    assert np.tril(matrix, -1).sum() == pytest.approx(expected.p_home)
    assert np.trace(matrix) == pytest.approx(expected.p_draw)
    assert result["over25"] == pytest.approx(expected.p_over)
    assert result["btts"] == pytest.approx(matrix[1:, 1:].sum())
    assert len(result["top"]) == 3
    assert [r["p"] for r in result["top"]] == pytest.approx(sorted(matrix.ravel(), reverse=True)[:3])
    for row in result["top"]:
        h, a = map(int, row["score"].split("-"))
        assert row["p"] == matrix[h, a]


@pytest.mark.parametrize(("league", "n", "ucl", "rel", "playoff"), [
    ("SP1", 20, 4, (18, 20), None),
    ("E0", 20, 4, (18, 20), None),
    ("I1", 20, 4, (18, 20), None),
    ("D1", 18, 4, (17, 18), (16, 16)),
    ("F1", 18, 3, (17, 18), (16, 16)),
])
def test_zones(league, n, ucl, rel, playoff):
    by_key = {z["key"]: (z["from"], z["to"]) for z in simulate.zones(league, n)}
    assert by_key == {"title": (1, 1), "ucl": (1, ucl), "rel": rel, **({"playoff": playoff} if playoff else {})}


def test_simulation_keeps_points_and_double_round_robin():
    table = pd.DataFrame(
        [("A", "B", 3, 0), ("B", "C", 1, 1), ("C", "D", 1, 0), ("D", "E", 2, 0)],
        columns=["home", "away", "home_goals", "away_goals"],
    ).assign(league="SP1", season=2026)
    remaining = simulate.remaining_fixtures(table)
    assert len(remaining) == 5 * 4 - len(table)
    assert ("B", "A") in remaining and ("A", "B") not in remaining
    lambdas = np.zeros((len(remaining), 2))
    result = simulate.simulate_league(table, remaining, lambdas, rho=-0.1, n_sims=500)
    assert result["played"] == 4 and result["remaining"] == 16
    assert result["teams"][0]["team"] == "A"
    assert result["teams"][0]["p"]["title"] == 1
    expected = {"A": 3, "B": 1, "C": 4, "D": 3, "E": 0}
    for team in result["teams"]:
        assert team["points_now"] == expected[team["team"]]
        # Todos los partidos pendientes terminan 0-0 con ambas tasas a cero.
        final = team["points_now"] + 8 - team["played"]
        assert team["points_p10"] == team["xpts_final"] == team["points_p90"] == final
        assert sum(team["positions"]) == pytest.approx(1)
        assert "playoff" not in team["p"]
    np.testing.assert_allclose(np.array([t["positions"] for t in result["teams"]]).sum(axis=0), 1)
