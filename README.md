<p align="center">
  <img src="web/public/favicon.svg" width="56" alt="Halfline">
</p>

<h1 align="center">Halfline</h1>

<p align="center">
  1X2 probabilities for Europe’s top five football leagues, compared with bookmakers and Polymarket.
</p>

<p align="center">
  <img alt="Python" src="https://img.shields.io/badge/Python-3.12-3776AB?logo=python&logoColor=white">
  <img alt="React" src="https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-6-3178C6?logo=typescript&logoColor=white">
  <a href="https://github.com/MrJuandi/halfline/actions/workflows/tests.yml"><img alt="Tests" src="https://github.com/MrJuandi/halfline/actions/workflows/tests.yml/badge.svg"></a>
</p>

<p align="center">
  <img src="docs/assets/app.jpg" width="800" alt="Halfline matchday view with model probabilities">
</p>

<p align="center"><a href="https://mrjuandi.github.io/halfline/">Live site</a> · <a href="https://juandiegodiaz.vercel.app/work/halfline">Case study</a></p>

---

Before each match, Halfline estimates the probability of a home win, a draw and an away win. It removes the margin from the odds to get the probability implied by the market, and compares it with its own models: Elo with squad value (xG-adjusted), Dixon-Coles and meta-models. Everything is evaluated out of sample.

The app interface and the technical notes in `docs/` are in Spanish.

## Features

- **Matchday:** a 14-day calendar of upcoming matches with the model's probability; the market (bookmakers or, as a fallback, Polymarket) is shown as aligned bars with a one-line summary of where they differ, plus the most likely scorelines.
- **Match sheet:** scoreline probabilities (Dixon-Coles), shot map with xG, xG race, momentum, line-ups, heat maps and advanced statistics.
- **Leagues and teams:** table with expected goals (xG) and expected points (xPts), recent form, Elo and underlying performance, and a season projection (10,000 simulations: title, Champions League and relegation odds).
- **Players and styles:** a map of nine player roles and team playing styles, role profiles with per-90 percentiles and similar players.
- **Model:** a visual walkthrough of how the rating becomes a probability; log-loss, Brier and RPS by league, calibration and simulated returns with confidence intervals.
- **Markets:** each bookmaker's margin, market biases and a comparison with Polymarket.

## Results

Out-of-sample test: 2025/26 and 2026/27 seasons, about 2,300 matches. Lower is better.

| Model | Log-loss |
|---|---|
| Closing market (margin removed) | 0.9694 |
| Pre-closing market (margin removed) | 0.9705 |
| Elo + squad value | 0.9856 |
| xG-adjusted Elo | 0.9871 |
| Historical frequencies | 1.0692 |

The market is still ahead of the models. Details are in [`docs/modelos.md`](docs/modelos.md) and [`docs/sesgos_mercado.md`](docs/sesgos_mercado.md) (Spanish).

## Architecture

```
futdata/             Ingestion, cleaning, features, models and API
├── football_data    Results and closing odds
├── espn             Statistics, line-ups and fixtures
├── understat        xG per match
├── pitchapi         Shots with coordinates, momentum and heat maps
├── transfermarkt    Squad market values
├── polymarket       Prediction-market prices
├── matches          Master match table joining every source
├── team_stats       Per-team, per-match statistics
├── features         Pre-match features, without information leakage
├── styles           Team playing styles (PCA + clusters)
├── player_styles    Player roles and per-90 profiles
├── models/          Elo, goals, margin removal, evaluation, biases and season projection
└── api              Read-only Flask API
web/                 React + TypeScript + Vite frontend
tests/               pytest tests
scripts/             Local development and GitHub Pages deploy
deploy/              VM that records the live Polymarket order book
docs/                Technical notes on data, models and design
```

## Getting started

Requirements: Python 3.12 or later and Node 22 or later.

```bash
pip install -r requirements.txt
npm install --prefix web
```

Data (not versioned):

```bash
python -m futdata download          # raw sources: football_data, espn, understat, transfermarkt, pitchapi
python -m futdata.matches           # master match table
python -m futdata.team_stats        # per-team match statistics
python -m futdata.polymarket        # Polymarket price history
python -m futdata.polymarket open   # open Polymarket markets for the matchday
python -m futdata.features          # feature table
python -m futdata.models.evaluate   # training and evaluation
python -m futdata.models.simulate   # season projection
python -m futdata.styles            # team playing styles
python -m futdata.player_seasons    # player seasons
python -m futdata.player_styles     # player roles and profiles
python -m futdata.crests            # team crests and colours
```

PitchAPI needs a key in `.env`:

```bash
PITCHAPI_KEY=your_key
```

Development:

```bash
./scripts/dev.sh                    # API on :8000 and web on http://localhost:5173
```

Tests:

```bash
python -m pytest
```

Publishing (GitHub Pages, [mrjuandi.github.io/halfline](https://mrjuandi.github.io/halfline/)):

```bash
./scripts/deploy_pages.sh           # export every API response to static JSON, build and push to gh-pages
./scripts/deploy_pages.sh --dry-run # build into web/dist without publishing
```

Pages has no server, so the published site is a snapshot of the local data at the time of the deploy (about 23,000 JSON files, ~340 MB). Run it again after updating the data.

## API

| Endpoint | Description |
|---|---|
| `GET /api/meta` | Data coverage and date |
| `GET /api/upcoming?days=` | Upcoming matches with probabilities, scorelines and market source |
| `GET /api/matches?league=&season=&team=&limit=` | Played matches |
| `GET /api/matches/<match_id>` | Full match sheet with predicted scorelines |
| `GET /api/leagues/<league>/table?season=` | Table with xG and xPts |
| `GET /api/leagues/<league>/projection` | Season projection and zone probabilities |
| `GET /api/model/explain` | Elo parameters, rating-to-probability curve, ratings and an example |
| `GET /api/teams/<league>/<team>?season=` | Team page |
| `GET /api/teams` | Available teams |
| `GET /api/analysis/<league>/<team>?season=` | Team analysis: squad, formations, shots and style |
| `GET /api/styles` | Team playing-style map |
| `GET /api/players?season=&league=` | Player role map (`season=now` for the last 900 minutes) |
| `GET /api/players/<player_id>?season=` | Player profile with per-90 percentiles and similar players |
| `GET /api/model` | Out-of-sample evaluation: metrics, calibration and simulated returns |
| `GET /api/markets` | Bookmakers compared with Polymarket |
| `GET /api/crests/<file>` | Team crest images |

## Stack

Python · pandas · NumPy · SciPy · scikit-learn · Flask · React · TypeScript · Vite · Tailwind CSS · d3 · Motion
