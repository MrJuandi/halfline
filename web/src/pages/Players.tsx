import { extent } from 'd3-array'
import { scaleLinear } from 'd3-scale'
import { AnimatePresence, motion } from 'motion/react'
import { Search } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { MapFilters, MapGroupCard, MapGroupGrid, MapLabels } from '../components/map-layout'
import { useMapWidth } from '../components/use-map-width'
import { PageHeader, useCrumbs } from '../components/shell'
import { PlayerPhoto } from '../components/team'
import { cx, ErrorState, Panel, PanelHeader, Segmented, Skeleton, TeamBadge } from '../components/ui'
import { playerUrl, playersUrl, useApi, type PlayerDot, type PlayerMap, type PlayerProfile, type PlayerRole, teamName as tn } from '../lib/api'
import { LEAGUE_ORDER, LEAGUES, num, seasonLabel } from '../lib/format'

const ease = [0.16, 1, 0.3, 1] as const

const normalize = (value: string) => value.trim().toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '')

function RoleMap({ data, selected, onSelect, role }: { data: PlayerMap; selected: PlayerDot | undefined; onSelect: (id: string) => void; role: string }) {
  const [ref, width] = useMapWidth<HTMLDivElement>()
  const [hover, setHover] = useState<PlayerDot | null>(null)
  const height = width < 480 ? 440 : 550
  const margin = width < 480 ? 12 : 24
  const [x0 = -1, x1 = 1] = extent(data.players, (p) => p.pc1)
  const [y0 = -1, y1 = 1] = extent(data.players, (p) => p.pc2)
  const x = scaleLinear().domain([Math.min(x0, 0) - 0.3, Math.max(x1, 0) + 0.3]).range([margin, width - margin])
  const y = scaleLinear().domain([Math.min(y0, 0) - 0.3, Math.max(y1, 0) + 0.3]).range([height - 34, 34])
  const dense = data.players.length > 800
  const inRole = (p: PlayerDot) => p.role === role
  const dots = role === 'all' ? data.players : [...data.players.filter((p) => !inRole(p)), ...data.players.filter(inRole)]
  const groups = data.roles.roles.filter((r) => role === 'all' || r.key === role)
  const tip = hover && data.players.includes(hover) ? hover : null
  const labelOnLeft = selected && x(selected.pc1) > width / 2
  const axisText = { fontSize: width < 480 ? 9 : 11, fill: 'var(--text-muted)' }

  return (
    <div ref={ref} className="relative w-full" style={{ height }}>
      {width > 0 && (
        <svg width={width} height={height} className="block" aria-label="Mapa de roles por creación y cercanía al gol">
          <g stroke="var(--border)" strokeDasharray="3 5" pointerEvents="none">
            <line x1={x(0)} x2={x(0)} y1={24} y2={height - 24} />
            <line x1={margin} x2={width - margin} y1={y(0)} y2={y(0)} />
          </g>
          <g className="font-mono" {...axisText}>
            <text x={margin} y={17}>↑ más creación</text>
            <text x={width - margin} y={height - 11} textAnchor="end">más cerca del gol →</text>
          </g>
          {dots.map((p) => {
            const active = inRole(p) || p === selected
            return (
              <circle
                key={p.player_id + p.team}
                cx={x(p.pc1)}
                cy={y(p.pc2)}
                r={dense ? (active ? 2.6 : 1.9) : (active ? 3 : 2.5)}
                fill={active ? 'var(--accent)' : 'var(--border-strong)'}
                opacity={active ? 1 : role === 'all' ? 0.55 : 0.15}
                onMouseEnter={() => setHover(p)}
                onMouseLeave={() => setHover(null)}
                onClick={() => onSelect(p.player_id)}
                className="cursor-pointer"
              />
            )
          })}
          <MapLabels groups={groups.map((r) => ({ id: r.key, name: r.name, x: x(r.pc[0]), y: y(r.pc[1]) }))} width={width} top={33} bottom={height - 32} />
          {selected && (
            <g pointerEvents="none">
              <circle cx={x(selected.pc1)} cy={y(selected.pc2)} r={3} fill="var(--accent)" />
              <circle cx={x(selected.pc1)} cy={y(selected.pc2)} r={8} fill="none" stroke="var(--accent)" strokeWidth={1.5} />
              <text x={x(selected.pc1) + (labelOnLeft ? -12 : 12)} y={y(selected.pc2) + 4} textAnchor={labelOnLeft ? 'end' : 'start'} className="font-mono" fontSize={11} fill="var(--accent)" stroke="var(--surface-1)" strokeWidth={4} style={{ paintOrder: 'stroke' }}>
                {selected.name}
              </text>
            </g>
          )}
        </svg>
      )}
      {tip && (
        <div className="pointer-events-none absolute z-10 flex w-56 max-w-full items-center gap-2.5 border border-line-strong bg-surface-2 px-3 py-2" style={{ left: Math.max(0, Math.min(x(tip.pc1) + 12, width - 232)), top: Math.max(y(tip.pc2) - 65, 4) }}>
          <PlayerPhoto name={tip.name} photo={tip.photo} size={28} />
          <div className="min-w-0">
            <div className="text-label font-medium">{tip.name}</div>
            <div className="text-caption text-muted">{tn(tip.team)} · {num(tip.minutes, 0)} min</div>
            <div className="text-caption text-muted">{data.roles.roles.find((r) => r.key === tip.role)?.name}</div>
          </div>
        </div>
      )}
    </div>
  )
}

function RoleCards({ data, role, onSelect }: { data: PlayerMap; role: string; onSelect: (key: string) => void }) {
  return (
    <MapGroupGrid>
      {data.roles.roles.map((r) => {
        const players = data.players.filter((p) => p.role === r.key).sort((a, b) => b.minutes - a.minutes)
        return (
          <MapGroupCard key={r.key} name={r.name} count={players.length} active={role === r.key} onSelect={() => onSelect(role === r.key ? 'all' : r.key)}>
            <ul aria-label="Rasgos destacados" className="mt-1 flex flex-wrap gap-1">
              {r.traits_high.slice(0, 3).map((trait) => <li key={trait} className="border border-line px-1.5 py-0.5 text-micro text-muted">{trait}</li>)}
            </ul>
            <ol aria-label="Jugadores con más minutos" className="mt-2 space-y-0.5 text-caption">
              {players.slice(0, 3).map((p) => (
                <li key={p.player_id + p.team} className="flex items-baseline justify-between gap-2">
                  <span>{p.name}</span>
                  <span className="text-right text-subtle">{tn(p.team)}</span>
                </li>
              ))}
            </ol>
          </MapGroupCard>
        )
      })}
    </MapGroupGrid>
  )
}

/* ---------------------------------------------------------------- perfil */

function Profile({ id, roles, onSelect }: { id: string; roles: Record<string, PlayerRole>; onSelect: (id: string) => void }) {
  const [which, setWhich] = useState<number | 'now' | undefined>(undefined)
  const { data: p, error } = useApi<PlayerProfile>(playerUrl(id, which))
  if (error) return <ErrorState message="Este jugador no tiene perfil." hint="Hacen falta al menos 900 minutos en una temporada." />
  if (!p) return <Skeleton className="h-[640px] w-full" />
  const role = roles[p.role]
  const feats = [...p.features].sort((a, b) => b.pct_role - a.pct_role)
  return (
    <motion.div key={id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3, ease }} className="flex flex-col gap-6">
      <Panel className="relative overflow-hidden">
        <div className="absolute inset-x-0 top-0 h-0.5 bg-accent" />
        <div className="relative flex items-center gap-4 px-5 py-5">
          <PlayerPhoto name={p.name} photo={p.photo} size={64} />
          <div className="min-w-0">
            <div className="text-[22px] font-semibold leading-7 tracking-[-0.02em]">{p.name}</div>
            <Link to={`/equipos/${p.league}/${encodeURIComponent(p.team)}?temporada=${p.season}&tab=plantilla`} className="mt-1 flex items-center gap-1.5 text-label text-muted hover:text-fg">
              <TeamBadge team={p.team} size={16} /> {tn(p.team)} · {p.window === 'now' ? 'estado actual' : seasonLabel(p.season)}
            </Link>
            <div className="mt-2 inline-flex h-6 items-center border border-line px-2 text-caption font-medium text-muted">
              {role.name}
            </div>
            {p.window === 'now' && (
              <div className="mt-1.5 text-micro text-subtle">
                Últimos {num(p.minutes, 0)} minutos · {p.this_season} partidos de 26/27{p.short_sample ? ' · muestra corta' : ''}
              </div>
            )}
          </div>
        </div>
        {(p.seasons.length > 0 || p.has_now) && (
          <div className="relative flex flex-wrap gap-1 border-t border-line px-4 py-2.5">
            {[...p.seasons.map((x) => ({ v: x as number | 'now', l: seasonLabel(x) })), ...(p.has_now ? [{ v: 'now' as const, l: 'Ahora' }] : [])].map((o) => {
              const active = (p.window === 'now' && o.v === 'now') || (p.window === 'season' && o.v === p.season)
              return (
                <button
                  key={String(o.v)}
                  onClick={() => setWhich(o.v)}
                  className={cx('h-6 rounded-full px-2 text-micro transition-colors', active ? 'bg-surface-3 text-fg' : 'text-subtle hover:text-fg')}
                >
                  {o.l}
                </button>
              )
            })}
          </div>
        )}
        <div className="relative grid grid-cols-2 gap-px border-t border-line bg-line sm:grid-cols-4">
          {[
            ['Minutos', num(p.minutes, 0)],
            ['Goles · xG', `${p.goals} · ${num(p.xg, 1)}`],
            ['Asist. · xA', `${p.assists} · ${num(p.xa, 1)}`],
            ['Nota', num(p.rating, 2)],
          ].map(([k, v]) => (
            <div key={k} className="min-w-0 bg-surface-1 px-4 py-3">
              <div className="text-micro text-subtle">{k}</div>
              <div className="num mt-0.5 text-label font-medium">{v}</div>
            </div>
          ))}
        </div>
      </Panel>

      <Panel>
        <PanelHeader title="Huella" sub={`Percentil dentro de su rol (${role.name.toLowerCase()}) · valores por 90 minutos`} />
        <ul className="space-y-1.5 p-4">
          {feats.map((f, i) => (
            <li key={f.key} className="grid grid-cols-[150px_minmax(0,1fr)_56px] items-center gap-3 text-caption">
              <span className="truncate text-muted">{f.label}</span>
              <span className="relative h-2 rounded-full bg-surface-3">
                <motion.span
                  className="seg absolute inset-y-0 left-0"
                  style={{ background: 'var(--accent)', opacity: 0.35 + (f.pct_role / 100) * 0.65 }}
                  initial={{ width: 0 }}
                  animate={{ width: `${f.pct_role}%` }}
                  transition={{ duration: 0.55, delay: i * 0.02, ease }}
                />
              </span>
              <span className="num text-right text-muted">{num(f.value, f.value >= 10 ? 0 : 2)}</span>
            </li>
          ))}
        </ul>
      </Panel>

      <Panel>
        <PanelHeader title="Se parece a" sub="Jugadores-temporada con el perfil más cercano en las cinco ligas" />
        <ul className="divide-y divide-line">
          {p.similar.map((s) => (
            <li key={s.player_id + s.season}>
              <button onClick={() => onSelect(s.player_id)} className="grid w-full grid-cols-[32px_minmax(0,1fr)_96px] items-center gap-3 px-4 py-2 text-left transition-colors hover:bg-surface-2">
                <PlayerPhoto name={s.name} photo={s.photo} size={30} />
                <span className="min-w-0">
                  <span className="block truncate text-label font-medium">{s.name}</span>
                  <span className="block truncate text-caption text-subtle">
                    {tn(s.team)} · {seasonLabel(s.season)} · <span className="text-muted">{roles[s.role]?.name}</span>
                  </span>
                </span>
                <span className="flex items-center gap-2">
                  <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-3">
                    <span className="seg block h-full bg-accent" style={{ width: `${s.similarity * 100}%` }} />
                  </span>
                  <span className="num w-7 text-right text-caption text-muted">{Math.round(s.similarity * 100)}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </Panel>

      {p.history.length > 1 && (
        <Panel>
          <PanelHeader title="Trayectoria" sub="Rol en cada temporada con más de 900 minutos" />
          <ol className="flex flex-wrap gap-2 p-4">
            {p.history.map((h) => (
              <li key={h.season + h.team} className="rounded-ctl bg-surface-2 px-2.5 py-1.5 text-caption">
                <span className="num text-subtle">{seasonLabel(h.season)}</span>{' '}
                <span className="text-muted">{tn(h.team)}</span>{' '}
                <span className="text-muted">{roles[h.role]?.name}</span>
              </li>
            ))}
          </ol>
        </Panel>
      )}
    </motion.div>
  )
}

/* ---------------------------------------------------------------- página */

export default function Players() {
  const [params, setParams] = useSearchParams()
  const rawSeason = params.get('temporada')
  const season: number | 'now' = !rawSeason || rawSeason === 'now' ? 'now' : Number(rawSeason)
  const league = params.get('liga') ?? 'all'
  const selected = params.get('jugador')
  const [query, setQuery] = useState('')
  const mapAnchor = useRef<HTMLElement>(null)
  const { data, error } = useApi<PlayerMap>(playersUrl(season, league))
  useCrumbs([{ label: 'Jugadores' }])
  const set = (k: string, v: string | null) => {
    const p = new URLSearchParams(params)
    if (v === null) p.delete(k)
    else p.set(k, v)
    setParams(p, { replace: true })
  }
  const roles = useMemo(() => Object.fromEntries((data?.roles.roles ?? []).map((r) => [r.key, r])), [data])
  const role = data?.roles.roles.find((r) => r.key === params.get('rol'))?.key ?? 'all'
  const matches = useMemo(() => {
    const q = normalize(query)
    if (!data || q.length < 2) return []
    return data.players.filter((p) => normalize(p.name).includes(q))
  }, [data, query])
  const mappedPlayer = matches.length === 1 ? matches[0] : data?.players.find((p) => p.player_id === selected)
  const revealMap = () => {
    const map = mapAnchor.current
    if (map && map.getBoundingClientRect().top > window.innerHeight - 280) map.scrollIntoView({ block: 'start' })
  }

  if (error) return <ErrorState message="No se pudieron cargar los jugadores." hint="Genera los perfiles con python -m futdata.player_styles y reinicia la API." />

  return (
    <>
      <PageHeader
        title="Jugadores"
        sub={data && `${num(data.players.length, 0)} jugadores · ${data.roles.roles.length} roles · ${data.season === 'now' ? 'últimos 900 min' : seasonLabel(data.season)}`}
      />
      {!data ? (
        <Skeleton className="h-[640px] w-full" />
      ) : (
        <div className={cx('grid grid-cols-1 gap-6', selected && '2xl:grid-cols-[minmax(0,1fr)_400px]')}>
          <div className="flex min-w-0 flex-col gap-4">
            <MapFilters>
              <Segmented
                id="pl-season"
                value={data.season}
                onChange={(v) => set('temporada', v === 'now' ? null : String(v))}
                options={[...data.seasons.map((x) => ({ value: x as number | 'now', label: seasonLabel(x) })), { value: 'now' as const, label: 'Ahora' }]}
              />
              <Segmented
                id="pl-league"
                value={league}
                onChange={(v) => set('liga', v === 'all' ? null : v)}
                options={[{ value: 'all', label: 'Todas' }, ...LEAGUE_ORDER.map((c) => ({ value: c, label: LEAGUES[c].short }))]}
              />
              <div className="relative w-full min-w-0 sm:w-64">
                <label className="flex h-9 w-full items-center gap-2 border border-line bg-surface-1 px-3 text-label transition-colors focus-within:bg-surface-3">
                  <Search size={14} className="text-subtle" />
                  <input aria-label="Buscar jugador" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar jugador" className="min-w-0 w-full bg-transparent outline-none placeholder:text-subtle" />
                </label>
                <AnimatePresence>
                  {normalize(query).length >= 2 && (
                    <motion.ul initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="absolute left-0 z-20 mt-1 w-64 max-w-full overflow-hidden rounded-panel border border-line-strong bg-surface-2 p-1 float-shadow">
                      {matches.length === 0 && <li className="px-2 py-1.5 text-caption text-muted">Sin coincidencias</li>}
                      {matches.slice(0, 6).map((p) => (
                        <li key={p.player_id + p.team}>
                          <button
                            onClick={() => {
                              set('jugador', p.player_id)
                              setQuery('')
                              revealMap()
                            }}
                            className="flex w-full items-center gap-2.5 rounded-ctl px-2 py-1.5 text-left hover:bg-surface-3"
                          >
                            <PlayerPhoto name={p.name} photo={p.photo} size={24} />
                            <span className="min-w-0 flex-1 truncate text-label">{p.name}</span>
                            <span className="truncate text-caption text-subtle">{tn(p.team)}</span>
                          </button>
                        </li>
                      ))}
                    </motion.ul>
                  )}
                </AnimatePresence>
              </div>
            </MapFilters>
            <section aria-labelledby="roles-heading">
              <h2 id="roles-heading" className="mb-2 text-h3">Roles</h2>
              <RoleCards data={data} role={role} onSelect={(key) => {
                set('rol', key === 'all' ? null : key)
                revealMap()
              }} />
            </section>
            <section ref={mapAnchor} aria-labelledby="map-heading" className="scroll-mt-16">
              <div className="mb-2 flex items-center justify-between gap-2">
                <h2 id="map-heading" className="text-h3">Mapa de jugadores</h2>
                {role !== 'all' && (
                  <button type="button" onClick={() => set('rol', null)} className="border border-line px-2 py-1 font-mono text-caption text-muted hover:text-fg">
                    Todos los roles
                  </button>
                )}
              </div>
              <Panel className="overflow-hidden">
                <RoleMap data={data} selected={mappedPlayer} onSelect={(id) => set('jugador', id)} role={role} />
              </Panel>
            </section>
          </div>
          {selected && (
            <div className="min-w-0">
              <Profile key={selected} id={selected} roles={roles} onSelect={(id) => set('jugador', id)} />
            </div>
          )}
        </div>
      )}
    </>
  )
}
