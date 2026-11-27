"""Tests de la capa web (futdata.web_data) y de la API Flask. Se saltan sin data/processed/matches.parquet."""
import json
from datetime import datetime, timedelta, timezone

import pytest

from futdata.common import ROOT

MATCHES = ROOT / "data" / "processed" / "matches.parquet"


def _require_data():
    if not MATCHES.exists():
        pytest.skip("sin data/processed/matches.parquet")


def test_meta_has_five_leagues():
    _require_data()
    from futdata.web_data import meta
    data = meta()
    assert len(data["leagues"]) == 5
    assert {lg["code"] for lg in data["leagues"]} == {"SP1", "E0", "I1", "D1", "F1"}
    json.dumps(data, allow_nan=False)  # sin NaN


def test_table_2025_sp1():
    _require_data()
    from futdata.web_data import table
    data = table("SP1", 2025)
    rows = data["rows"]
    assert len(rows) == 20
    assert rows[0]["pts"] >= rows[-1]["pts"]
    assert sum(r["played"] for r in rows) == 2 * 380
    json.dumps(data, allow_nan=False)


def test_match_detail_sp1_2026_has_shots_momentum_and_possession():
    _require_data()
    from futdata.web_data import match_detail, matches
    found = None
    for item in matches(league="SP1", season=2026):
        detail = match_detail(item["match_id"])
        if detail["shots"] and detail["momentum"]:
            found = detail
            break
    assert found is not None, "ningún partido de SP1 2026 con tiros y momentum"
    assert all(0 <= s["x"] <= 105 for s in found["shots"] if s["x"] is not None)
    possession = next(s for s in found["stats"] if s["key"] == "possession")
    assert possession["home"] + possession["away"] == pytest.approx(100, abs=1.5)
    json.dumps(found, allow_nan=False)


def test_team_series_non_empty():
    _require_data()
    from futdata.web_data import table, team
    name = table("SP1", 2025)["rows"][0]["team"]
    data = team("SP1", name)
    assert data is not None
    assert len(data["series"]) > 0
    assert data["summary"]["played"] == len(data["matches"])


def test_upcoming_returns_future_kickoffs():
    _require_data()
    from futdata.web_data import upcoming
    now = datetime.now(timezone.utc)
    data = upcoming(21)
    assert isinstance(data, list)
    for item in data:
        assert datetime.fromisoformat(item["kickoff"]) > now


def test_api_meta_200_and_unknown_match_404():
    _require_data()
    from futdata.api import app
    client = app.test_client()
    response = client.get("/api/meta")
    assert response.status_code == 200
    assert response.get_json()["leagues"]
    missing = client.get("/api/matches/xxx")
    assert missing.status_code == 404
    assert missing.get_json()["error"] == "not_found"


def test_model_eval_matches_report():
    """La evaluación de la web recalcula el log-loss del test y coincide con model_report.json."""
    _require_data()
    from futdata.web_data import model_eval
    data = model_eval()
    if data is None:
        pytest.skip("sin informe del modelo")
    total = next(r for r in data["leagues"] if r["league"] is None)
    shown = next(r for r in data["ranking"] if r["model"] == data["model"])
    assert total["n"] == shown["n"]
    assert abs(total["model"]["logloss"] - shown["logloss"]) < 0.002
    for cal in (data["calibration"]["model"], data["calibration"]["market"]):
        assert all(0 <= c["freq"] <= 1 and c["n"] >= 30 for c in cal)
    json.dumps(data, allow_nan=False)


def test_match_detail_exposes_overround_and_model():
    """La ficha trae las cuotas medias tal cual, su margen y las probabilidades sin margen."""
    _require_data()
    from futdata.web_data import match_detail, matches
    m = next(x for x in matches(limit=200) if x["market"])
    d = match_detail(m["match_id"])
    o = d["pre_match"]["market"]["overround"]
    assert o is not None and 0 <= o < 0.15
    odds = d["pre_match"]["market"]["odds"]
    assert abs(sum(1 / v for v in odds.values()) - (1 + o)) < 0.002
    assert abs(sum(d["pre_match"]["market"]["pre"].values()) - 1) < 0.01
    model = d["pre_match"]["model"]
    if model is not None:
        assert abs(sum(model["probs"].values()) - 1) < 0.01


def test_markets_polymarket_has_no_margin():
    _require_data()
    from futdata.web_data import markets
    data = markets()
    if data is None:
        pytest.skip("sin datos de Polymarket")
    assert data["books"]["mean"] > 0.02 > abs(data["polymarket"]["mean"])
    assert sum(data["books"]["hist"]) == sum(data["polymarket"]["hist"]) == data["n"]


def test_upcoming_model_sums_to_one_and_uses_only_past_matches():
    """Las probabilidades de /api/upcoming suman 1 y solo usan partidos anteriores al saque inicial:
    con el historial cortado justo antes de un partido ya jugado se reproduce su predicción fuera
    de muestra de model_predictions.parquet, y un historial que lo incluye no predice."""
    _require_data()
    from futdata.matches import PROCESSED
    from futdata.models import data
    from futdata.web_data import _elo_params, _model_by_id, elo_forecast, elo_state, upcoming
    report = PROCESSED / "model_report.json"
    if not report.is_file() or not _model_by_id():
        pytest.skip("sin informe del modelo")
    for item in upcoming(21):
        if item["model"] is not None:
            assert abs(sum(item["model"].values()) - 1) < 0.01

    params = _elo_params()
    history = data.load()
    target = history[history.match_id.isin(_model_by_id().keys())].iloc[-1]
    past = history[history.kickoff < target.kickoff]
    probs = elo_forecast(elo_state(past, params), target.home, target.away, target.kickoff)
    assert probs is not None
    assert abs(sum(probs.values()) - 1) < 1e-9
    expected = _model_by_id()[target.match_id]
    assert all(abs(probs[k] - expected[k]) < 0.01 for k in probs)

    leaky = history[history.kickoff <= target.kickoff]
    assert elo_forecast(elo_state(leaky, params), target.home, target.away, target.kickoff) is None


def test_upcoming_market_from_fixtures_csv(tmp_path, monkeypatch):
    """Con filas de las cinco ligas en fixtures.csv (nombres y fecha local UK de Football-Data),
    upcoming() devuelve el mercado sin margen (método de potencia) de esos partidos."""
    _require_data()
    import numpy as np
    import pandas as pd

    from futdata import web_data
    from futdata.models.margin import fair
    picked = {}
    for item in web_data.upcoming(21):
        picked.setdefault(item["league"], item)
    if len(picked) < 5:
        pytest.skip("sin partidos programados de las cinco ligas en ESPN")
    odds = (2.10, 3.40, 3.60)  # margen ~6 %
    rows = [{"Div": it["league"],
             "Date": pd.Timestamp(it["kickoff"]).tz_convert("Europe/London").strftime("%d/%m/%Y"),
             "Time": "15:00", "HomeTeam": it["home"], "AwayTeam": it["away"],
             "AvgH": odds[0], "AvgD": odds[1], "AvgA": odds[2]} for it in picked.values()]
    path = tmp_path / "fixtures.csv"
    pd.DataFrame(rows).to_csv(path, index=False, encoding="utf-8-sig")
    monkeypatch.setattr(web_data, "FIXTURES", path)

    expected = fair(np.array([odds], dtype=float))[0]
    by_id = {it["espn_id"]: it for it in web_data.upcoming(21)}
    for it in picked.values():
        market = by_id[it["espn_id"]]["market"]
        assert market is not None, (it["league"], it["home"], it["away"])
        assert by_id[it["espn_id"]]["market_source"] == "casas"
        assert abs(sum(market.values()) - 1) < 0.01  # _clean redondea a 3 decimales
        assert np.allclose([market["home"], market["draw"], market["away"]], expected, atol=1e-3)


def test_upcoming_polymarket_fallback_without_data(tmp_path, monkeypatch):
    import pandas as pd

    from futdata import polymarket, web_data

    kickoff = datetime.now(timezone.utc) + timedelta(days=1)
    monkeypatch.setattr(web_data, "TEAM_NAMES", tmp_path / "team_names.csv")
    web_data.TEAM_NAMES.touch()
    monkeypatch.setattr(web_data, "ESPN_SCOREBOARD", tmp_path / "espn")
    monkeypatch.setattr(web_data, "PROCESSED", tmp_path)
    monkeypatch.setattr(web_data, "FIXTURES", tmp_path / "fixtures.csv")
    monkeypatch.setattr(web_data, "_espn_names", lambda: {("SP1", "Club A"): "A", ("SP1", "Club B"): "B"})
    monkeypatch.setattr(web_data, "_upcoming_state", lambda: None)
    monkeypatch.setattr(web_data, "_upcoming_scorelines", lambda *_: {})
    monkeypatch.setattr(polymarket, "OUT", tmp_path / "polymarket")
    linked = {"league": "SP1", "pm_home": "Alias A", "pm_away": "Alias B", "home": "A", "away": "B"}
    pd.DataFrame([linked]).to_parquet(tmp_path / "polymarket.parquet")

    path = web_data.ESPN_SCOREBOARD / "SP1" / kickoff.strftime("%Y%m.json")
    path.parent.mkdir(parents=True)
    path.write_text(json.dumps({"events": [{"id": "123", "date": kickoff.isoformat(), "competitions": [{
        "status": {"type": {"name": "STATUS_SCHEDULED"}},
        "competitors": [{"homeAway": "home", "team": {"displayName": "Club A"}},
                        {"homeAway": "away", "team": {"displayName": "Club B"}}],
    }]}]}))
    slug = f"lal-a-b-{kickoff.date()}"
    event = {"slug": slug, "startTime": kickoff.isoformat(),
             "teams": [{"ordering": "home", "alias": "Alias A", "abbreviation": "a"},
                       {"ordering": "away", "alias": "Alias B", "abbreviation": "b"}],
             "markets": [{"slug": f"{slug}-{label}", "outcomes": '["No", "Yes"]',
                          "outcomePrices": json.dumps([1 - p, p])}
                         for label, p in zip(("a", "draw", "b"), (0.51, 0.25, 0.25))]}
    path = polymarket.OUT / "open" / "SP1.json"
    path.parent.mkdir(parents=True)
    path.write_text(json.dumps([event]))
    match, = web_data.upcoming(2)
    assert match["market_source"] == "polymarket"
    assert match["market"] == pytest.approx({"home": 0.51 / 1.01, "draw": 0.25 / 1.01, "away": 0.25 / 1.01},
                                            abs=0.001)

    pd.DataFrame([{"Div": "SP1", "Date": pd.Timestamp(kickoff).tz_convert("Europe/London").strftime("%d/%m/%Y"),
                   "HomeTeam": "A", "AwayTeam": "B", "AvgH": 2, "AvgD": 3, "AvgA": 4}]).to_csv(
        web_data.FIXTURES, index=False)
    match, = web_data.upcoming(2)
    assert match["market_source"] == "casas"
    web_data.FIXTURES.unlink()

    event["markets"][0]["outcomePrices"] = '["0.40", "0.60"]'
    path.write_text(json.dumps([event]))
    match, = web_data.upcoming(2)
    assert match["market"] is None and match["market_source"] is None


def test_new_endpoints_404_without_artifacts(tmp_path, monkeypatch):
    from futdata import web_data
    from futdata.api import app
    from futdata.models import explain

    monkeypatch.setattr(web_data, "PROCESSED", tmp_path)
    web_data._upcoming_state.cache_clear()
    explain._explanation.cache_clear()
    try:
        client = app.test_client()
        for endpoint in ("/api/model/xg", "/api/model/live", "/api/model/explain",
                         "/api/leagues/SP1/projection", "/api/leagues/ZZ/projection"):
            response = client.get(endpoint)
            assert response.status_code == 404
            assert response.get_json()["error"] == "not_found"
        (tmp_path / "xg_model.json").write_text('{"n": 123}')
        assert client.get("/api/model/xg").get_json() == {"n": 123}
        (tmp_path / "season_sim.json").write_text('{"leagues":{"SP1":{"remaining":25}}}')
        assert client.get("/api/leagues/SP1/projection").get_json() == {"remaining": 25}
        assert client.get("/api/leagues/ZZ/projection").status_code == 404
    finally:
        web_data._upcoming_state.cache_clear()
        explain._explanation.cache_clear()


def test_match_detail_enriches_shots_and_live_with_optional_artifacts(tmp_path, monkeypatch):
    import pandas as pd

    from futdata import web_data
    from futdata.api import app

    monkeypatch.setattr(web_data, "PROCESSED", tmp_path)
    rec = {"match_id": "m1", "pitch_dir": str(tmp_path), "league": "SP1", "season": 2025,
           "kickoff": "2025-10-01T15:00:00+00:00", "home": "A", "away": "B", "home_goals": 2, "away_goals": 1,
           "home_xg": None, "away_xg": None, "mkt_home": None, "mkt_draw": None, "mkt_away": None,
           "has_heatmaps": False}
    monkeypatch.setattr(web_data, "_base_by_id", lambda: {"m1": rec})
    monkeypatch.setattr(web_data, "_feature_by_id", dict)
    monkeypatch.setattr(web_data, "_stats_by_key", dict)
    monkeypatch.setattr(web_data, "_last_results", lambda *_: [])
    monkeypatch.setattr(web_data, "_model_by_id", dict)
    (tmp_path / "shots.json").write_text('{"data":{"periods":[{"shots":[{"id":"s1"},{"id":"s2"}]}]}}')
    client = app.test_client()
    empty = client.get("/api/matches/m1").get_json()
    assert empty["scorelines"] is None and empty["live"] is None
    assert [s["xg_own"] for s in empty["shots"]] == [None, None]

    rows = [("m1", "s1", 0.24), ("m2", "s2", 0.78)]
    pd.DataFrame(rows, columns=["match_id", "shot_id", "xg_own"]).to_parquet(tmp_path / "shots_xg.parquet")
    rows = [("m1", 7, 0.5, 0.3, 0.2), ("m1", 0, 0.4, 0.3, 0.3), ("m2", 0, 0.5, 0.2, 0.3)]
    pd.DataFrame(rows, columns=["match_id", "minute", "p_home", "p_draw", "p_away"]).to_parquet(
        tmp_path / "live_probs.parquet")
    (tmp_path / "model_report.json").write_text('{"elegidos":{"Dixon-Coles xG/goles":{"rho":-0.1}}}')
    cols = ["match_id", "Dixon-Coles xG/goles|lam_home", "Dixon-Coles xG/goles|lam_away"]
    pd.DataFrame([("m1", 1.6, 1.1)], columns=cols).to_parquet(tmp_path / "model_predictions.parquet")
    detail = client.get("/api/matches/m1").get_json()
    assert [s["shot_id"] for s in detail["shots"]] == ["s1", "s2"]
    assert [s["xg_own"] for s in detail["shots"]] == [0.24, None]
    assert detail["live"] == [{"minute": 0, "home": 0.4, "draw": 0.3, "away": 0.3},
                              {"minute": 7, "home": 0.5, "draw": 0.3, "away": 0.2}]
    assert detail["scorelines"]["lam_home"] == 1.6
