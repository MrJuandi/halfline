export const OUTCOMES = [
  { key: 'home', label: 'Local', sign: '1' },
  { key: 'draw', label: 'Empate', sign: 'X' },
  { key: 'away', label: 'Visitante', sign: '2' },
] as const

export const isDisagreement = (delta: number) => Math.abs(delta) + Number.EPSILON >= 0.05
export const isoDay = (key: string) => `${key}T12:00:00Z`
export const calendarKeys = (today: string) => Array.from({ length: 14 }, (_, i) =>
  new Date(Date.parse(isoDay(today)) + i * 86_400_000).toISOString().slice(0, 10),
)
export const jornadaRowId = (matchId: string) => `jornada-partido-${matchId}`
