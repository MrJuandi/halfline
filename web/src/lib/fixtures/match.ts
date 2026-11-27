import type { LivePoint, MatchDetail, Probs, Scorelines, Shot, Upcoming } from '../api'

function poissonPmf(lam: number, maxK = 5): number[] {
  const out: number[] = []
  let fact = 1
  for (let k = 0; k <= maxK; k++) {
    if (k > 0) fact *= k
    out.push((Math.exp(-lam) * lam ** k) / fact)
  }
  return out
}

/** Genera una matriz de marcadores Poisson coherente con las probabilidades 1X2 (solo DEV si falta el campo). */
function buildExampleScorelines(probs: Probs): Scorelines {
  const ratio = Math.max(0.35, Math.min(2.8, (probs.home + 0.12) / (probs.away + 0.12)))
  const baseTotal = 2.55 - (probs.draw - 0.25) * 1.4
  const lamHome = Math.round(((baseTotal * ratio) / (1 + ratio)) * 100) / 100
  const lamAway = Math.round(((baseTotal * 1) / (1 + ratio)) * 100) / 100

  const ph = poissonPmf(lamHome, 5)
  const pa = poissonPmf(lamAway, 5)
  const matrix = ph.map((h) => pa.map((a) => h * a))
  const totalP = matrix.flat().reduce((a, b) => a + b, 0) || 1
  const norm = matrix.map((row) => row.map((v) => v / totalP))

  let over25 = 0
  let btts = 0
  const flat: { score: string; p: number }[] = []
  norm.forEach((row, hg) => {
    row.forEach((p, ag) => {
      if (hg + ag >= 3) over25 += p
      if (hg >= 1 && ag >= 1) btts += p
      flat.push({ score: `${hg}–${ag}`, p })
    })
  })
  flat.sort((a, b) => b.p - a.p)

  return {
    lam_home: lamHome,
    lam_away: lamAway,
    matrix: norm,
    over25,
    btts,
    top: flat.slice(0, 3),
  }
}

export function getUpcomingFixture(): Upcoming[] {
  const fixtures = [
    { league: "E0", home: "Arsenal", away: "Chelsea", model: { home: 0.55, draw: 0.25, away: 0.20 }, market: { home: 0.49, draw: 0.26, away: 0.25 }, market_source: "casas" },
    { league: "SP1", home: "Barcelona", away: "Ath Bilbao", model: { home: 0.66, draw: 0.21, away: 0.13 }, market: { home: 0.64, draw: 0.23, away: 0.13 }, market_source: "polymarket" },
    { league: "D1", home: "Dortmund", away: "Leverkusen", model: { home: 0.39, draw: 0.28, away: 0.33 }, market: null, market_source: null },
  ] satisfies Pick<Upcoming, "league" | "home" | "away" | "model" | "market" | "market_source">[]
  return fixtures.map((match, i) => {
    const date = new Date()
    date.setUTCHours(19 + i, 0, 0, 0)
    date.setUTCDate(date.getUTCDate() + 1 + Math.floor(i / 2))
    return { ...match, kickoff: date.toISOString(), espn_id: `ejemplo-${i}`, scorelines: buildExampleScorelines(match.model) }
  })
}

function buildExampleLive(d: MatchDetail): LivePoint[] {
  const pre = d.pre_match.model?.probs ?? d.pre_match.market.pre ?? { home: 0.42, draw: 0.28, away: 0.3 }
  const goals = d.shots.filter((s) => s.outcome === 'goal')
  const pts: LivePoint[] = []
  for (let m = 0; m <= 90; m += 2) {
    const rem = Math.max(0.02, (90 - m) / 90)
    const hg = goals.filter((g) => g.side === 'home' && g.minute <= m).length
    const ag = goals.filter((g) => g.side === 'away' && g.minute <= m).length
    const diff = hg - ag
    const drift = diff * (1.2 + (1 - rem) * 1.9)
    const expH = pre.home * Math.exp(drift) * (diff > 0 ? 1 + (1 - rem) * 0.6 : 1)
    const expA = pre.away * Math.exp(-drift) * (diff < 0 ? 1 + (1 - rem) * 0.6 : 1)
    const expD = pre.draw * Math.exp(-Math.abs(diff) * (0.9 + (1 - rem) * 1.4)) * (diff === 0 ? 1 + (1 - rem) * 0.9 : 1)
    const s = expH + expD + expA
    pts.push({ minute: m, home: expH / s, draw: expD / s, away: expA / s })
  }
  return pts
}

function deriveExampleShotXgOwn(shots: Shot[]): Shot[] {
  return shots.map((s) => {
    if (s.xg_own != null) return s
    const dx = Math.max(1, 105 - s.x)
    const dy = Math.abs(s.y - 34)
    const factor = 0.88 + ((Math.round(dx + dy) % 7) - 3) * 0.04
    return { ...s, xg_own: Math.round(Math.min(0.95, Math.max(0.01, s.xg * factor)) * 1000) / 1000 }
  })
}

export function getMatchFixture(): MatchDetail {
  const detail: MatchDetail = {
    match: {"match_id": "SP1_20261123_Levante_Elche", "league": "SP1", "season": 2026, "kickoff": "2026-11-23T20:00:00+00:00", "home": "Levante", "away": "Elche", "home_goals": 1, "away_goals": 1, "home_xg": 0.81, "away_xg": 0.34, "market": {"home": 0.442, "draw": 0.26, "away": 0.298}, "has_heatmaps": false},
    pre_match: {"home": {"elo": 1494.825, "rest_days": 15.104, "form": {"xg_for": 1.014, "xg_against": 1.83, "goals_for": 1.0, "goals_against": 1.2, "points": 1.0}, "last5": ["D", "W", "L", "L", "D"]}, "away": {"elo": 1463.486, "rest_days": 15.292, "form": {"xg_for": 1.212, "xg_against": 1.46, "goals_for": 0.6, "goals_against": 0.6, "points": 1.0}, "last5": ["D", "D", "W", "L", "L"]}, "market": {"pre": {"home": 0.442, "draw": 0.26, "away": 0.298}, "close": {"home": 0.478, "draw": 0.257, "away": 0.264}, "overround": 0.069, "odds": {"home": 2.15, "draw": 3.54, "away": 3.11}}, "model": {"name": "Elo ajustado", "probs": {"home": 0.468, "draw": 0.273, "away": 0.258}}},
    stats: [],
    shots: [
      {"side": "home", "player": "Roger Brugué", "minute": 3, "x": 92.2, "y": 33.47, "xg": 0.06, "xgot": 0, "outcome": "saved", "situation": "RegularPlay", "body": "left_foot", "xg_own": null},
      {"side": "home", "player": "Thiago Fernández", "minute": 6, "x": 90.6, "y": 48.55, "xg": 0.03, "xgot": 0, "outcome": "miss", "situation": "RegularPlay", "body": "right_foot", "xg_own": null},
      {"side": "home", "player": "Dani Requena", "minute": 8, "x": 88.18, "y": 33.77, "xg": 0.07, "xgot": 0, "outcome": "miss", "situation": "RegularPlay", "body": "left_foot", "xg_own": null},
      {"side": "home", "player": "Oriol Rey", "minute": 14, "x": 87.53, "y": 32.63, "xg": 0.04, "xgot": 0, "outcome": "saved", "situation": "FromCorner", "body": "right_foot", "xg_own": null},
      {"side": "away", "player": "Lucas Cepeda", "minute": 22, "x": 82.6, "y": 27.7, "xg": 0.03, "xgot": 0, "outcome": "miss", "situation": "RegularPlay", "body": "left_foot", "xg_own": null},
      {"side": "home", "player": "Adrián De La Fuente", "minute": 24, "x": 69.98, "y": 27.53, "xg": 0.01, "xgot": 0, "outcome": "miss", "situation": "RegularPlay", "body": "right_foot", "xg_own": null},
      {"side": "home", "player": "Adrián De La Fuente", "minute": 25, "x": 73.14, "y": 40.55, "xg": 0.01, "xgot": 0, "outcome": "saved", "situation": "IndividualPlay", "body": "right_foot", "xg_own": null},
      {"side": "home", "player": "Thiago Fernández", "minute": 27, "x": 93.3, "y": 29.8, "xg": 0.03, "xgot": 0, "outcome": "miss", "situation": "RegularPlay", "body": "head", "xg_own": null},
      {"side": "home", "player": "Iván Romero", "minute": 38, "x": 90.3, "y": 29.63, "xg": 0.06, "xgot": 0, "outcome": "miss", "situation": "RegularPlay", "body": "right_foot", "xg_own": null},
      {"side": "home", "player": "Adrián De La Fuente", "minute": 42, "x": 72.91, "y": 51.71, "xg": 0.01, "xgot": 0, "outcome": "saved", "situation": "IndividualPlay", "body": "right_foot", "xg_own": null},
      {"side": "away", "player": "Roy Revivo", "minute": 62, "x": 99.69, "y": 47.36, "xg": 0.05, "xgot": 0.39, "outcome": "goal", "situation": "RegularPlay", "body": "right_foot", "xg_own": null},
      {"side": "home", "player": "Roger Brugué", "minute": 67, "x": 96.51, "y": 39.55, "xg": 0.08, "xgot": 0, "outcome": "saved", "situation": "ThrowInSetPiece", "body": "left_foot", "xg_own": null},
      {"side": "home", "player": "Roger Brugué", "minute": 70, "x": 92.8, "y": 24.84, "xg": 0.14, "xgot": 0, "outcome": "miss", "situation": "RegularPlay", "body": "left_foot", "xg_own": null},
      {"side": "away", "player": "Roy Revivo", "minute": 76, "x": 88.7, "y": 42.18, "xg": 0.04, "xgot": 0, "outcome": "miss", "situation": "RegularPlay", "body": "left_foot", "xg_own": null},
      {"side": "home", "player": "Adrián De La Fuente", "minute": 78, "x": 79.78, "y": 22.39, "xg": 0.04, "xgot": 0, "outcome": "saved", "situation": "FreeKick", "body": "right_foot", "xg_own": null},
      {"side": "home", "player": "Jon Olasagasti", "minute": 80, "x": 81.7, "y": 33.54, "xg": 0.04, "xgot": 0, "outcome": "miss", "situation": "RegularPlay", "body": "left_foot", "xg_own": null},
      {"side": "home", "player": "Adrián De La Fuente", "minute": 84, "x": 74.83, "y": 37.66, "xg": 0.03, "xgot": 0, "outcome": "saved", "situation": "FreeKick", "body": "right_foot", "xg_own": null},
      {"side": "home", "player": "Dani Requena", "minute": 88, "x": 94.87, "y": 37.58, "xg": 0.11, "xgot": 0.93, "outcome": "goal", "situation": "RegularPlay", "body": "right_foot", "xg_own": null},
      {"side": "home", "player": "Etta Eyong", "minute": 89, "x": 77.3, "y": 44.28, "xg": 0.02, "xgot": 0.04, "outcome": "saved", "situation": "RegularPlay", "body": "right_foot", "xg_own": null},
      {"side": "home", "player": "Jon Olasagasti", "minute": 90, "x": 79.56, "y": 40.81, "xg": 0.02, "xgot": 0, "outcome": "saved", "situation": "RegularPlay", "body": "left_foot", "xg_own": null},
      {"side": "home", "player": "Marc Santos", "minute": 90, "x": 78.88, "y": 37.74, "xg": 0.02, "xgot": 0, "outcome": "saved", "situation": "SetPiece", "body": "left_foot", "xg_own": null},
      {"side": "away", "player": "Federico Redondo", "minute": 90, "x": 92.3, "y": 41.06, "xg": 0.22, "xgot": 0.37, "outcome": "saved", "situation": "FastBreak", "body": "left_foot", "xg_own": null}
    ],
    momentum: [
      {"minute": 0, "value": 0},
      {"minute": 1, "value": 16},
      {"minute": 2, "value": 52},
      {"minute": 3, "value": 100},
      {"minute": 4, "value": 95},
      {"minute": 5, "value": 65},
      {"minute": 6, "value": 27},
      {"minute": 7, "value": 22},
      {"minute": 8, "value": 22},
      {"minute": 9, "value": 0},
      {"minute": 10, "value": -5},
      {"minute": 11, "value": -27},
      {"minute": 12, "value": -16},
      {"minute": 13, "value": 3},
      {"minute": 14, "value": 19},
      {"minute": 15, "value": 24},
      {"minute": 16, "value": 14},
      {"minute": 17, "value": 19},
      {"minute": 18, "value": 14},
      {"minute": 19, "value": 16},
      {"minute": 20, "value": 11},
      {"minute": 21, "value": 11},
      {"minute": 22, "value": -11},
      {"minute": 23, "value": -11},
      {"minute": 24, "value": -11},
      {"minute": 25, "value": 11},
      {"minute": 26, "value": 16},
      {"minute": 27, "value": 49},
      {"minute": 28, "value": 38},
      {"minute": 29, "value": 33},
      {"minute": 30, "value": 0},
      {"minute": 31, "value": -5},
      {"minute": 32, "value": -16},
      {"minute": 33, "value": -33},
      {"minute": 34, "value": -38},
      {"minute": 35, "value": -33},
      {"minute": 36, "value": -35},
      {"minute": 37, "value": -24},
      {"minute": 38, "value": 35},
      {"minute": 39, "value": 65},
      {"minute": 40, "value": 71},
      {"minute": 41, "value": 43},
      {"minute": 42, "value": 33},
      {"minute": 43, "value": 27},
      {"minute": 44, "value": 8},
      {"minute": 45, "value": 24},
      {"minute": 45.5, "value": 23},
      {"minute": 46, "value": 0},
      {"minute": 47, "value": -11},
      {"minute": 48, "value": -16},
      {"minute": 49, "value": -16},
      {"minute": 50, "value": 0},
      {"minute": 51, "value": 41},
      {"minute": 52, "value": 46},
      {"minute": 53, "value": 46},
      {"minute": 54, "value": 0},
      {"minute": 55, "value": -5},
      {"minute": 56, "value": -11},
      {"minute": 57, "value": 0},
      {"minute": 58, "value": -11},
      {"minute": 59, "value": -5},
      {"minute": 60, "value": -27},
      {"minute": 61, "value": -24},
      {"minute": 62, "value": -49},
      {"minute": 63, "value": -27},
      {"minute": 64, "value": -8},
      {"minute": 65, "value": 0},
      {"minute": 66, "value": 5},
      {"minute": 67, "value": 5},
      {"minute": 68, "value": 33},
      {"minute": 69, "value": 22},
      {"minute": 70, "value": 41},
      {"minute": 71, "value": 30},
      {"minute": 72, "value": 24},
      {"minute": 73, "value": 5},
      {"minute": 74, "value": 8},
      {"minute": 75, "value": 30},
      {"minute": 76, "value": -57},
      {"minute": 77, "value": -52},
      {"minute": 78, "value": -62},
      {"minute": 79, "value": 30},
      {"minute": 80, "value": 11},
      {"minute": 81, "value": 0},
      {"minute": 82, "value": 22},
      {"minute": 83, "value": 41},
      {"minute": 84, "value": 52},
      {"minute": 85, "value": -3},
      {"minute": 86, "value": -33},
      {"minute": 87, "value": -16},
      {"minute": 88, "value": 38},
      {"minute": 89, "value": 54},
      {"minute": 90, "value": 33},
      {"minute": 90.5, "value": 7},
      {"minute": 90.75, "value": 0}
    ],
    events: [
      {"type": "substitution", "minute": 22, "added": 0, "side": "home", "player": "Nacho Pérez", "detail": "Jeremy Toljan", "own_goal": false, "penalty": false},
      {"type": "yellowcard", "minute": 28, "added": 0, "side": "home", "player": "", "detail": null, "own_goal": false, "penalty": false},
      {"type": "yellowcard", "minute": 40, "added": 0, "side": "home", "player": "Aïssa Mandi", "detail": null, "own_goal": false, "penalty": false},
      {"type": "substitution", "minute": 46, "added": 0, "side": "away", "player": "Thomas Lemar", "detail": "Abiel Osorio", "own_goal": false, "penalty": false},
      {"type": "yellowcard", "minute": 53, "added": 0, "side": "home", "player": "Thiago Fernández", "detail": null, "own_goal": false, "penalty": false},
      {"type": "substitution", "minute": 56, "added": 0, "side": "home", "player": "Marc Santos", "detail": "Manuel Sánchez", "own_goal": false, "penalty": false},
      {"type": "goal", "minute": 62, "added": 0, "side": "away", "player": "Roy Revivo", "detail": null, "own_goal": false, "penalty": false},
      {"type": "substitution", "minute": 66, "added": 0, "side": "away", "player": "Martim Neto", "detail": "Gonzalo Villar", "own_goal": false, "penalty": false},
      {"type": "yellowcard", "minute": 71, "added": 0, "side": "home", "player": "Oriol Rey", "detail": null, "own_goal": false, "penalty": false},
      {"type": "substitution", "minute": 77, "added": 0, "side": "home", "player": "Petar Ratkov", "detail": "Iván Romero", "own_goal": false, "penalty": false},
      {"type": "substitution", "minute": 78, "added": 0, "side": "home", "player": "Etta Eyong", "detail": "Oriol Rey", "own_goal": false, "penalty": false},
      {"type": "substitution", "minute": 81, "added": 0, "side": "away", "player": "Tete Morente", "detail": "Lucas Cepeda", "own_goal": false, "penalty": false},
      {"type": "substitution", "minute": 81, "added": 0, "side": "away", "player": "Matia Barzić", "detail": "Roy Revivo", "own_goal": false, "penalty": false},
      {"type": "yellowcard", "minute": 84, "added": 0, "side": "away", "player": "Federico Redondo", "detail": null, "own_goal": false, "penalty": false},
      {"type": "goal", "minute": 88, "added": 0, "side": "home", "player": "Dani Requena", "detail": null, "own_goal": false, "penalty": false},
      {"type": "substitution", "minute": 90, "added": 0, "side": "away", "player": "Grady Diangana", "detail": "Thomas Lemar", "own_goal": false, "penalty": false},
      {"type": "yellowcard", "minute": 90, "added": 5, "side": "home", "player": "Dani Requena", "detail": null, "own_goal": false, "penalty": false}
    ],
    lineups: null,
    heatmaps: null,
    advanced: null,
    live: null,
    scorelines: null,
  }
  return {
    ...detail,
    shots: deriveExampleShotXgOwn(detail.shots),
    live: buildExampleLive(detail),
    scorelines: buildExampleScorelines(detail.pre_match.model?.probs ?? { home: 0.42, draw: 0.28, away: 0.3 }),
  }
}
