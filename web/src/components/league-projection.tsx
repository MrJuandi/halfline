import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { api, teamName, useApiWithFixture, type LeagueCode, type Projection } from '../lib/api'
import { int, num, pct, seasonLabel } from '../lib/format'
import { Badge, ErrorState, Panel, PanelHeader, Skeleton, Stat, TeamBadge } from './ui'

const COLUMNS = [
  { key: 'title', label: 'Campeón' },
  { key: 'ucl', label: 'Champions' },
  { key: 'rel', label: 'Descenso' },
  { key: 'playoff', label: 'Promoción' },
] as const

const zoneColor = (key: Projection['zones'][number]['key']) =>
  key === 'rel' ? 'var(--neg)' : key === 'playoff' ? 'var(--away)' : 'var(--accent)'

function tint(color: string, value: number, max = 1) {
  return `color-mix(in srgb, ${color} ${Math.max(0, Math.min(1, value / max)) * 38}%, var(--surface-1))`
}

function PointsRange({ team, min, max }: { team: Projection['teams'][number]; min: number; max: number }) {
  const x = (v: number) => ((v - min) / Math.max(1, max - min)) * 100
  const lo = x(team.points_p10)
  const hi = x(team.points_p90)
  const expected = x(team.xpts_final)
  const description = `${num(team.xpts_final, 1)} puntos esperados · P10 ${num(team.points_p10, 1)} · P90 ${num(team.points_p90, 1)}`
  return (
    <div className="flex items-center justify-end gap-3 whitespace-nowrap" title={description}>
      <span aria-hidden className="relative block h-4 w-28">
        <span className="absolute inset-x-0 top-1/2 h-px bg-line" />
        <span className="absolute top-1/2 h-0.5 -translate-y-1/2 bg-accent/65" style={{ left: `${lo}%`, width: `${hi - lo}%` }} />
        <span className="absolute top-1/2 size-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent" style={{ left: `${expected}%` }} />
      </span>
      <span className="num w-10 font-semibold" aria-label={description}>{num(team.xpts_final, 1)}</span>
    </div>
  )
}

function ProjectionTable({ data, league }: { data: Projection; league: LeagueCode }) {
  const columns = COLUMNS.filter((c) => c.key !== 'playoff' || league === 'D1' || league === 'F1')
  const min = Math.min(...data.teams.flatMap((t) => [t.points_p10, t.xpts_final]))
  const max = Math.max(...data.teams.flatMap((t) => [t.points_p90, t.xpts_final]))
  return (
    <Panel>
      <PanelHeader title="Puntos finales" sub={`Temporada ${seasonLabel(data.season)}`} />
      <div className="relative overflow-x-auto" role="region" aria-label="Tabla de proyección" tabIndex={0}>
        <table className="w-full min-w-[615px] text-label">
          <thead className="border-y border-line text-caption text-muted">
            <tr>
              <th scope="col" className="px-4 py-2 text-left font-medium">Equipo</th>
              <th scope="col" className="px-2 py-2 text-right font-medium">Pts hoy</th>
              <th scope="col" className="px-4 py-2 text-right font-medium">Pts esperados <span className="block text-micro">P10–P90</span></th>
              {columns.map((c) => <th key={c.key} scope="col" className="px-3 py-2 text-right font-medium">{c.label}</th>)}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {data.teams.map((t) => (
              <tr key={t.team}>
                <th scope="row" className="px-4 py-2 text-left font-medium">
                  <Link className="inline-flex items-center gap-2 whitespace-nowrap hover:underline" to={`/equipos/${league}/${encodeURIComponent(t.team)}`}>
                    <TeamBadge team={t.team} size={20} />{teamName(t.team)}
                  </Link>
                </th>
                <td className="num px-2 text-right text-muted">{int(t.points_now)}</td>
                <td className="px-4 text-right"><PointsRange team={t} min={min} max={max} /></td>
                {columns.map((c) => (
                  <td key={c.key} className="num px-3 text-right" style={{ backgroundColor: tint(zoneColor(c.key), t.p[c.key] ?? 0) }} title={pct(t.p[c.key], 2)}>
                    {pct(t.p[c.key])}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  )
}

function Positions({ data }: { data: Projection }) {
  const count = Math.max(0, ...data.teams.map((t) => t.positions.length))
  const positions = Array.from({ length: count }, (_, i) => i + 1)
  if (!count) return <Panel className="p-5 text-label text-muted">Sin probabilidades por puesto</Panel>
  return (
    <Panel>
      <PanelHeader title="Puestos finales" aside={
        <ul className="flex flex-wrap gap-x-3 gap-y-1 text-caption text-muted">
          {data.zones.map((z) => <li key={z.key} className="whitespace-nowrap"><span className="num font-medium text-fg">{z.from}{z.to !== z.from && `–${z.to}`}</span> {z.label}</li>)}
        </ul>
      } />
      <div className="relative overflow-x-auto px-3 pb-3" role="region" aria-label="Mapa de puestos" tabIndex={0}>
        <table className="num w-full border-separate border-spacing-0.5 text-caption" style={{ minWidth: 142 + count * 36 }}>
          <thead>
            <tr>
              <th scope="col" className="px-2 text-left font-medium text-muted">Equipo</th>
              {positions.map((pos) => {
                const zones = data.zones.filter((z) => pos >= z.from && pos <= z.to)
                return (
                  <th scope="col" key={pos} className="px-1 py-2 font-medium" title={zones.map((z) => z.label).join(' · ')} style={{ borderTop: zones.length ? `2px solid ${zoneColor(zones[0].key)}` : undefined }}>
                    {pos}{zones.length > 0 && <span className="sr-only"> · {zones.map((z) => z.label).join(', ')}</span>}
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody>
            {data.teams.map((t) => (
              <tr key={t.team}>
                <th scope="row" className="px-2 text-left font-sans font-medium whitespace-nowrap">{teamName(t.team)}</th>
                {positions.map((pos) => {
                  const value = t.positions[pos - 1]
                  return <td key={pos} className="h-7 rounded-[3px] text-center whitespace-nowrap" style={{ backgroundColor: tint('var(--accent)', value ?? 0) }} title={pct(value, 2)} aria-label={pct(value, 2)}>{value >= 0.05 && pct(value)}</td>
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  )
}

export function LeagueProjection({ league }: { league: LeagueCode }) {
  const load = useMemo(() => import.meta.env.DEV
    ? () => import("../lib/fixtures/projection").then((m) => m.getProjectionFixture(league))
    : undefined, [league])
  const { data, error, isFixture, loading } = useApiWithFixture(api.projection(league), load)
  if (error) return <ErrorState message="No se pudo cargar la proyección." />
  if (loading) return <div className="space-y-6"><Skeleton className="h-20" /><Skeleton className="h-[680px]" /><Skeleton className="h-[620px]" /></div>
  if (!data?.teams.length) return <Panel className="p-6 text-label text-muted">Proyección no disponible</Panel>
  const teams = [...data.teams].sort((a, b) => b.xpts_final - a.xpts_final)
  const ordered = { ...data, teams }
  return (
    <div className="min-w-0 space-y-6">
      {isFixture && <Badge tone="warn">ejemplo</Badge>}
      <div className="grid grid-cols-3 gap-3">
        <Stat label="Jornadas" value={int(data.played)} sub="Jugadas" />
        <Stat label="Partidos" value={int(data.remaining)} sub="Restantes" />
        <Stat label="Simulaciones" value={int(10000)} />
      </div>
      <ProjectionTable data={ordered} league={league} />
      <Positions data={ordered} />
    </div>
  )
}
