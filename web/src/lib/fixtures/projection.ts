import type { LeagueCode, Projection } from '../api'

function gaussianPositions(n: number, meanRank: number, std: number): number[] {
  const raw = Array.from({ length: n }, (_, i) => Math.exp(-0.5 * ((i + 1 - meanRank) / std) ** 2))
  const s = raw.reduce((a, b) => a + b, 0)
  return raw.map((v) => v / s)
}

function buildLeagueProjection(
  league: LeagueCode,
  teams: { team: string; pts: number; xpts: number; spread: number }[],
): Projection {
  const n = teams.length
  const totalMatches = (n - 1) * 2
  const played = league === 'D1' || league === 'F1' ? 24 : 27
  const remaining = ((totalMatches - played) * n) / 2
  const hasPlayoff = league === 'D1' || league === 'F1'

  const zones: Projection['zones'] = [
    { key: 'title', label: 'Campeón', from: 1, to: 1 },
    { key: 'ucl', label: 'Champions', from: 1, to: 4 },
    ...(hasPlayoff ? [{ key: 'playoff' as const, label: 'Promoción', from: n - 2, to: n - 2 }] : []),
    { key: 'rel', label: 'Descenso', from: hasPlayoff ? n - 1 : n - 2, to: n },
  ]

  const rows: Projection['teams'] = teams.map((t, idx) => {
    const std = Math.max(1.0, Math.min(3.4, t.spread / 6))
    const positions = gaussianPositions(n, idx + 1, std)
    const sumRange = (from: number, to: number) =>
      positions.slice(from - 1, to).reduce((a, b) => a + b, 0)
    const pTitle = positions[0]
    const pUcl = sumRange(1, 4)
    const pPlayoff = hasPlayoff ? positions[n - 3] : undefined
    const pRel = sumRange(hasPlayoff ? n - 1 : n - 2, n)
    return {
      team: t.team,
      points_now: t.pts,
      played,
      xpts_final: t.xpts,
      points_p10: Math.round((t.xpts - t.spread) * 10) / 10,
      points_p90: Math.round((t.xpts + t.spread) * 10) / 10,
      p: {
        title: pTitle,
        ucl: pUcl,
        rel: pRel,
        ...(pPlayoff !== undefined ? { playoff: pPlayoff } : {}),
      },
      positions,
    }
  })

  return { season: 2025, played, remaining, zones, teams: rows }
}

const TEAMS_BY_LEAGUE: Record<LeagueCode, { team: string; pts: number; xpts: number; spread: number }[]> = {
  SP1: [
    { team: 'Barcelona', pts: 63, xpts: 84.2, spread: 6.4 },
    { team: 'Real Madrid', pts: 60, xpts: 81.5, spread: 6.8 },
    { team: 'Ath Madrid', pts: 56, xpts: 76.1, spread: 6.5 },
    { team: 'Ath Bilbao', pts: 49, xpts: 67.4, spread: 6.9 },
    { team: 'Villarreal', pts: 46, xpts: 64.2, spread: 7.1 },
    { team: 'Betis', pts: 41, xpts: 56.8, spread: 7.4 },
    { team: 'Sociedad', pts: 39, xpts: 53.9, spread: 7.3 },
    { team: 'Celta', pts: 38, xpts: 52.1, spread: 7.5 },
    { team: 'Mallorca', pts: 37, xpts: 50.4, spread: 7.2 },
    { team: 'Vallecano', pts: 36, xpts: 49.0, spread: 7.1 },
    { team: 'Osasuna', pts: 34, xpts: 47.6, spread: 7.4 },
    { team: 'Girona', pts: 33, xpts: 46.8, spread: 7.6 },
    { team: 'Sevilla', pts: 33, xpts: 45.9, spread: 7.2 },
    { team: 'Getafe', pts: 31, xpts: 43.2, spread: 6.9 },
    { team: 'Espanol', pts: 29, xpts: 40.5, spread: 7.1 },
    { team: 'Valencia', pts: 27, xpts: 39.1, spread: 7.0 },
    { team: 'Alaves', pts: 26, xpts: 37.2, spread: 6.8 },
    { team: 'Leganes', pts: 25, xpts: 35.8, spread: 6.7 },
    { team: 'Las Palmas', pts: 23, xpts: 33.4, spread: 6.5 },
    { team: 'Valladolid', pts: 18, xpts: 26.2, spread: 5.9 },
  ],
  E0: [
    { team: 'Liverpool', pts: 67, xpts: 87.6, spread: 6.1 },
    { team: 'Arsenal', pts: 58, xpts: 79.4, spread: 6.4 },
    { team: 'Man City', pts: 54, xpts: 75.2, spread: 6.8 },
    { team: "Nott'm Forest", pts: 51, xpts: 69.8, spread: 7.1 },
    { team: 'Chelsea', pts: 49, xpts: 68.1, spread: 7.2 },
    { team: 'Newcastle', pts: 47, xpts: 66.5, spread: 7.0 },
    { team: 'Brighton', pts: 46, xpts: 63.4, spread: 7.3 },
    { team: 'Aston Villa', pts: 45, xpts: 62.0, spread: 7.2 },
    { team: 'Bournemouth', pts: 44, xpts: 60.8, spread: 7.4 },
    { team: 'Fulham', pts: 42, xpts: 57.9, spread: 7.1 },
    { team: 'Brentford', pts: 40, xpts: 54.6, spread: 7.2 },
    { team: 'Crystal Palace', pts: 36, xpts: 50.2, spread: 7.0 },
    { team: 'Man United', pts: 34, xpts: 48.7, spread: 7.4 },
    { team: 'Tottenham', pts: 34, xpts: 48.1, spread: 7.6 },
    { team: 'Everton', pts: 33, xpts: 45.4, spread: 6.8 },
    { team: 'West Ham', pts: 32, xpts: 44.1, spread: 6.9 },
    { team: 'Wolves', pts: 26, xpts: 38.2, spread: 6.7 },
    { team: 'Leeds', pts: 24, xpts: 34.8, spread: 6.5 },
    { team: 'Burnley', pts: 21, xpts: 31.5, spread: 6.3 },
    { team: 'Sunderland', pts: 19, xpts: 28.4, spread: 6.1 },
  ],
  I1: [
    { team: 'Inter', pts: 61, xpts: 82.4, spread: 6.2 },
    { team: 'Napoli', pts: 60, xpts: 80.1, spread: 6.5 },
    { team: 'Atalanta', pts: 58, xpts: 78.3, spread: 6.6 },
    { team: 'Juventus', pts: 52, xpts: 71.9, spread: 6.8 },
    { team: 'Lazio', pts: 50, xpts: 68.7, spread: 7.0 },
    { team: 'Bologna', pts: 47, xpts: 65.1, spread: 6.9 },
    { team: 'Fiorentina', pts: 45, xpts: 62.6, spread: 7.1 },
    { team: 'Milan', pts: 44, xpts: 61.9, spread: 7.3 },
    { team: 'Roma', pts: 43, xpts: 60.4, spread: 7.1 },
    { team: 'Udinese', pts: 39, xpts: 52.8, spread: 7.0 },
    { team: 'Torino', pts: 34, xpts: 47.2, spread: 6.8 },
    { team: 'Genoa', pts: 32, xpts: 44.5, spread: 6.9 },
    { team: 'Como', pts: 30, xpts: 42.3, spread: 7.1 },
    { team: 'Verona', pts: 26, xpts: 37.9, spread: 6.8 },
    { team: 'Cagliari', pts: 26, xpts: 37.1, spread: 6.7 },
    { team: 'Lecce', pts: 25, xpts: 35.6, spread: 6.6 },
    { team: 'Parma', pts: 24, xpts: 34.9, spread: 6.8 },
    { team: 'Empoli', pts: 22, xpts: 32.4, spread: 6.5 },
    { team: 'Venezia', pts: 19, xpts: 28.1, spread: 6.2 },
    { team: 'Monza', pts: 15, xpts: 23.8, spread: 5.8 },
  ],
  D1: [
    { team: 'Bayern Munich', pts: 61, xpts: 82.8, spread: 5.8 },
    { team: 'Leverkusen', pts: 53, xpts: 74.1, spread: 6.2 },
    { team: 'Ein Frankfurt', pts: 45, xpts: 63.4, spread: 6.8 },
    { team: 'Mainz', pts: 44, xpts: 60.7, spread: 6.9 },
    { team: 'Freiburg', pts: 42, xpts: 58.2, spread: 6.7 },
    { team: 'RB Leipzig', pts: 41, xpts: 57.9, spread: 6.9 },
    { team: 'Stuttgart', pts: 38, xpts: 54.6, spread: 7.0 },
    { team: 'Wolfsburg', pts: 37, xpts: 52.3, spread: 6.8 },
    { team: "M'gladbach", pts: 37, xpts: 51.8, spread: 6.9 },
    { team: 'Dortmund', pts: 35, xpts: 51.2, spread: 7.2 },
    { team: 'Augsburg', pts: 32, xpts: 44.7, spread: 6.6 },
    { team: 'Werder Bremen', pts: 30, xpts: 42.9, spread: 6.7 },
    { team: 'Union Berlin', pts: 26, xpts: 37.5, spread: 6.5 },
    { team: 'Hoffenheim', pts: 25, xpts: 36.2, spread: 6.8 },
    { team: 'St Pauli', pts: 22, xpts: 32.8, spread: 6.4 },
    { team: 'Bochum', pts: 18, xpts: 27.6, spread: 6.1 },
    { team: 'Heidenheim', pts: 16, xpts: 25.1, spread: 5.9 },
    { team: 'Holstein Kiel', pts: 14, xpts: 22.7, spread: 5.7 },
  ],
  F1: [
    { team: 'Paris SG', pts: 62, xpts: 84.5, spread: 5.6 },
    { team: 'Marseille', pts: 49, xpts: 68.4, spread: 6.5 },
    { team: 'Nice', pts: 46, xpts: 63.9, spread: 6.7 },
    { team: 'Monaco', pts: 44, xpts: 62.7, spread: 6.9 },
    { team: 'Lille', pts: 44, xpts: 61.8, spread: 6.6 },
    { team: 'Lyon', pts: 42, xpts: 58.6, spread: 6.8 },
    { team: 'Strasbourg', pts: 37, xpts: 52.1, spread: 6.9 },
    { team: 'Lens', pts: 36, xpts: 50.4, spread: 6.7 },
    { team: 'Brest', pts: 36, xpts: 49.8, spread: 6.8 },
    { team: 'Toulouse', pts: 33, xpts: 46.2, spread: 6.6 },
    { team: 'Auxerre', pts: 31, xpts: 43.1, spread: 6.5 },
    { team: 'Rennes', pts: 29, xpts: 41.8, spread: 6.9 },
    { team: 'Angers', pts: 27, xpts: 38.4, spread: 6.4 },
    { team: 'Nantes', pts: 25, xpts: 36.2, spread: 6.5 },
    { team: 'Reims', pts: 23, xpts: 34.1, spread: 6.3 },
    { team: 'Le Havre', pts: 21, xpts: 30.8, spread: 6.1 },
    { team: 'St Etienne', pts: 20, xpts: 29.4, spread: 6.0 },
    { team: 'Montpellier', pts: 15, xpts: 23.2, spread: 5.6 },
  ],
}

export function getProjectionFixture(league: LeagueCode): Projection {
  return buildLeagueProjection(league, TEAMS_BY_LEAGUE[league] ?? TEAMS_BY_LEAGUE.SP1)
}
