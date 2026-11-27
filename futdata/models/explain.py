"""Curva, ratings y valor de plantilla del Elo mostrado en la web."""
from __future__ import annotations

import functools

import numpy as np
import pandas as pd

from futdata import web_data
from futdata.common import current_season
from futdata.models import ratings, simulate


def _starting_rating(before: dict, rivals: list[str], squad: dict, league: str, season: int,
                     team: str, params: dict) -> float:
    base = params["start_new"]
    predicted = ratings._value_start(before, rivals, squad.get((league, season, team)), squad, league, season)
    return base if predicted is None else base + params["value_weight"] * (predicted - base)


def _squad_explanations(history: pd.DataFrame, squad: dict, params: dict) -> list:
    new = ratings._newcomers(history)
    out = []
    for league, league_history in history.groupby("league", sort=False):
        promoted_by_season: dict[int, set[str]] = {}
        for lg, season, team in new:
            if lg == league:
                promoted_by_season.setdefault(season, set()).add(team)
        seasons = [s for s, teams in promoted_by_season.items() if all((league, s, t) in squad for t in teams)]
        if not seasons:
            continue
        season = max(seasons)
        played = league_history[league_history.season == season]
        teams = simulate.season_teams(played)
        promoted = promoted_by_season[season]
        rivals = [t for t in teams if t not in promoted]
        opening = web_data.elo_state(league_history[league_history.kickoff < played.kickoff.min()],
                                     params, squad)["ratings"]
        pairs = [(squad[(league, season, t)], opening[t]) for t in rivals
                 if (league, season, t) in squad and t in opening]
        if len(pairs) < 5:
            continue
        log_values, opening_ratings = np.array(pairs).T
        slope, intercept = np.polyfit(log_values, opening_ratings, 1)
        rows = []
        for team in teams:
            value = squad.get((league, season, team))
            start = None
            if team in promoted:
                first = played[(played.home == team) | (played.away == team)].index[0]
                before = web_data.elo_state(league_history.loc[league_history.index < first], params, squad)
                start = _starting_rating(before["ratings"], rivals, squad, league, season, team, params)
            rows.append({"team": team, "value_m": np.exp(value) / 1e6 if value is not None else None,
                         "rating": opening.get(team, start), "promoted": team in promoted, "start": start})
        out.append({"league": league, "season": season, "slope": slope, "intercept": intercept, "teams": rows})
    return out


def _example(state: dict) -> dict | None:
    upcoming = next((m for m in web_data.upcoming() if m["model"] and m["market"]), None)
    if upcoming is not None:
        home, away = upcoming["home"], upcoming["away"]
        rh, ra = state["ratings"][home], state["ratings"][away]
        return {**{k: upcoming[k] for k in ("home", "away", "kickoff", "model", "market")},
                "match_id": None, "rating_home": rh, "rating_away": ra, "r": rh - ra + state["home_adv"]}
    return _past_example()


@functools.lru_cache(maxsize=1)
def _past_example() -> dict | None:
    state = web_data._upcoming_state()
    history = state["history"]
    models = web_data._model_by_id()
    games = history[history.match_id.isin(models) & history[[f"mkt_p_{x}" for x in web_data.SIDES]].notna().all(1)]
    if games.empty:
        return None
    params = web_data._elo_params()
    squad = web_data._upcoming_squad()
    match = games.iloc[-1]
    past = history.loc[history.index < match.name]
    before = web_data.elo_state(past, params, squad)["ratings"]
    new = ratings._newcomers(history)
    league, season = match.league, match.season
    teams = simulate.season_teams(history[(history.league == league) & (history.season == season)])
    rivals = [t for t in teams if (league, season, t) not in new]
    already_played = past[(past.league == league) & (past.season == season)]
    for team in (match.home, match.away):
        if (league, season, team) in new and not ((already_played.home == team) | (already_played.away == team)).any():
            before[team] = _starting_rating(before, rivals, squad, league, season, team, params)
    rh, ra = before.get(match.home, 1500.0), before.get(match.away, 1500.0)
    return {"match_id": match.match_id, "home": match.home, "away": match.away, "kickoff": match.kickoff,
            "rating_home": rh, "rating_away": ra, "r": rh - ra + params["home"],
            "model": models[match.match_id], "market": {x: match[f"mkt_p_{x}"] for x in web_data.SIDES}}


@functools.lru_cache(maxsize=1)
def _explanation(season: int) -> dict | None:
    state = web_data._upcoming_state()
    layer = web_data.elo_layer(state, season)
    if layer is None:
        return None
    params = web_data._elo_params()
    history = state["history"]
    squad = web_data._upcoming_squad()
    differences = np.arange(-400, 401, 10)
    probs = layer.predict_proba(pd.DataFrame({"r": differences}))
    curve = [{"r": r, **dict(zip(web_data.SIDES, p))} for r, p in zip(differences, probs, strict=True)]
    current = {}
    for league, played in history[history.season == season].groupby("league"):
        current[league] = sorted(
            [{"team": t, "rating": state["ratings"][t]} for t in simulate.season_teams(played)],
            key=lambda row: -row["rating"])
    return web_data._clean({"params": params, "curve": curve, "ratings": current,
                           "squad": _squad_explanations(history, squad, params)})


def model_explain() -> dict | None:
    state = web_data._upcoming_state()
    if state is None:
        return None
    base = _explanation(current_season())
    if base is None:
        return None
    return {**base, "example": web_data._clean(_example(state))}
