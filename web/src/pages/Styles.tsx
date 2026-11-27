import { scaleLinear } from 'd3-scale'
import { useMemo, useRef } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { MapFilters, MapGroupCard, MapGroupGrid } from '../components/map-layout'
import { PageHeader, useCrumbs } from '../components/shell'
import { archetypeOf, Fingerprint, MiniMove, StyleMap } from '../components/stylemap'
import { cx, ErrorState, Panel, PanelHeader, Segmented, Skeleton, TeamBadge } from '../components/ui'
import { api, useApi, type ArchetypeKey, type Styles as StylesData, teamName as tn } from '../lib/api'
import { LEAGUE_ORDER, LEAGUES, num, pct, seasonLabel } from '../lib/format'

function Chapter({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-12 first:mt-0">
      <h2 className="mb-4 text-h2">{title}</h2>
      {children}
    </section>
  )
}

function LeagueAccents({ s }: { s: StylesData }) {
  const W = 900
  const H = 280
  const xs = s.leagues.map((l) => l.pc1)
  const ys = s.leagues.map((l) => l.pc2)
  const padX = (Math.max(...xs) - Math.min(...xs)) * 0.35 + 0.1
  const padY = (Math.max(...ys) - Math.min(...ys)) * 0.45 + 0.1
  const x = scaleLinear().domain([Math.min(...xs, 0) - padX, Math.max(...xs, 0) + padX]).range([40, W - 160])
  const y = scaleLinear().domain([Math.min(...ys, 0) - padY, Math.max(...ys, 0) + padY]).range([H - 30, 30])
  // Etiquetas sin solaparse: se ordenan por altura y se separan al menos 18px
  const labels = [...s.leagues].sort((a, b) => y(a.pc2) - y(b.pc2)).reduce<{ l: (typeof s.leagues)[number]; ly: number }[]>((acc, l) => {
    const prev = acc.at(-1)
    const ly = prev ? Math.max(y(l.pc2), prev.ly + 18) : y(l.pc2)
    return [...acc, { l, ly }]
  }, [])
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="block w-full">
      <line x1={x(0)} x2={x(0)} y1={10} y2={H - 10} stroke="var(--border-strong)" strokeDasharray="2 5" />
      <line x1={20} x2={W - 20} y1={y(0)} y2={y(0)} stroke="var(--border-strong)" strokeDasharray="2 5" />
      <text x={W - 20} y={y(0) - 8} textAnchor="end" className="font-mono" fontSize={11} fill="var(--text-subtle)">más dominio →</text>
      <text x={x(0) + 8} y={20} className="font-mono" fontSize={11} fill="var(--text-subtle)">↑ más físico y por fuera</text>
      {labels.map(({ l, ly }) => (
        <g key={l.league}>
          <line x1={x(l.pc1)} y1={y(l.pc2)} x2={x(l.pc1) + 22} y2={ly} stroke="var(--border-strong)" />
          <circle cx={x(l.pc1)} cy={y(l.pc2)} r={5} fill="var(--text-subtle)" stroke="var(--surface-1)" strokeWidth={2} />
          <text x={x(l.pc1) + 26} y={ly + 4} fontSize={13} fontWeight={600} fill="var(--text)">{LEAGUES[l.league].name}</text>
          <text x={x(l.pc1) + 26 + LEAGUES[l.league].name.length * 7.6 + 6} y={ly + 4} fontSize={11} fill="var(--text-subtle)" className="num">
            {num(l.pc1, 2)} · {num(l.pc2, 2)}
          </text>
        </g>
      ))}
    </svg>
  )
}

const archetypeDescriptions: Record<ArchetypeKey, string> = {
  aereo: 'Duelos aéreos y balón parado.',
  equilibrio: 'Presión alta, pocas ocasiones en contra.',
  dominio: 'Posesión y ocasiones en campo rival.',
  control: 'Pase preciso y llegadas de calidad.',
  directo: 'Balón largo y segundas jugadas.',
  sufridor: 'Bloque bajo y pocas llegadas.',
}

function ArchetypeCards({ s, season, league, selected, focus, onSelect, onFocus }: {
  s: StylesData; season: number | 'now'; league: string; selected: ArchetypeKey | null;
  focus: string | null; onSelect: (key: ArchetypeKey) => void; onFocus: (key: string | null) => void
}) {
  const pool = (season === 'now' ? s.current : s.teams.filter((t) => t.season === season)).filter((t) => league === 'all' || t.league === league)
  return (
    <MapGroupGrid>
      {s.archetypes.slice().sort((a, b) => b.pc[0] - a.pc[0]).map((a) => {
        const teams = pool.filter((t) => t.archetype === a.key).sort((x, y) => y.pc1 - x.pc1)
        return (
          <MapGroupCard key={a.key} name={a.name} count={teams.length} active={selected === a.key} onSelect={() => onSelect(a.key)}>
            <p className="mt-1 truncate text-caption text-muted" title={archetypeDescriptions[a.key]}>{archetypeDescriptions[a.key]}</p>
            <ul className="mt-2 flex flex-wrap gap-1">
              {teams.map((t) => {
                const key = `${t.league}|${t.team}`
                return (
                  <li key={key}>
                    <button type="button" aria-label={tn(t.team)} aria-pressed={focus === key} title={tn(t.team)} onClick={() => onFocus(focus === key ? null : key)} className={cx('relative z-10 grid size-7 place-items-center border hover:border-line-strong hover:bg-surface-2', focus === key ? 'border-accent' : 'border-transparent')}>
                      <TeamBadge team={t.team} size={18} />
                    </button>
                  </li>
                )
              })}
            </ul>
          </MapGroupCard>
        )
      })}
    </MapGroupGrid>
  )
}

export default function Styles() {
  const { data: s, error } = useApi<StylesData>(api.styles)
  const [params, setParams] = useSearchParams()
  useCrumbs([{ label: 'Estilos de juego' }])
  const seasons = useMemo(() => (s ? [...new Set(s.teams.map((t) => t.season))].sort() : []), [s])
  const rawSeason = params.get('temporada')
  const season: number | 'now' = !rawSeason || rawSeason === 'now' ? 'now' : Number(rawSeason)
  const league = params.get('liga') ?? 'SP1'
  const highlight = s?.archetypes.find((a) => a.key === params.get('arquetipo'))?.key ?? null
  const mapAnchor = useRef<HTMLDivElement>(null)
  const focus = params.get('equipo')
  const set = (k: string, v: string | null) => {
    const p = new URLSearchParams(params)
    if (v === null) p.delete(k)
    else p.set(k, v)
    setParams(p, { replace: true })
  }

  if (error) return <ErrorState message="No se pudieron cargar los estilos." hint="Genera los datos con python -m futdata.styles y recarga." />
  if (!s) return <Skeleton className="h-[720px] w-full" />

  const both = s.explained[0] + s.explained[1]
  const focusRows = focus ? s.teams.filter((t) => `${t.league}|${t.team}` === focus).sort((a, b) => a.season - b.season) : []
  const focusNow = focus ? s.current.find((t) => `${t.league}|${t.team}` === focus) : undefined
  const focusTeam = focusRows[0] ?? focusNow
  const selectArchetype = (key: ArchetypeKey) => set('arquetipo', highlight === key ? null : key)

  return (
    <>
      <PageHeader
        title="Estilos de juego"
        sub={`${num(s.n, 0)} equipos-temporada · 19 métricas · ${pct(both)} de la varianza`}
      />

      <Chapter title="Mapa de equipos">
        <div ref={mapAnchor} className="mb-3 scroll-mt-16">
          <MapFilters>
            <Segmented
              id="st-season"
              value={season}
              onChange={(v) => set('temporada', v === 'now' ? null : String(v))}
              options={[...seasons.map((x) => ({ value: x as number | 'now', label: seasonLabel(x) })), { value: 'now' as const, label: 'Ahora' }]}
            />
            <Segmented
              id="st-league"
              value={league}
              onChange={(v) => set('liga', v === 'SP1' ? null : v)}
              options={[{ value: 'all', label: 'Todas' }, ...LEAGUE_ORDER.map((c) => ({ value: c, label: LEAGUES[c].short }))]}
            />
          </MapFilters>
        </div>
        <div className="mb-3 flex flex-wrap gap-1.5" role="group" aria-label="Arquetipos del mapa">
          {s.archetypes.slice().sort((a, b) => b.pc[0] - a.pc[0]).map((a) => (
            <button
              key={a.key}
              type="button"
              aria-pressed={highlight === a.key}
              onClick={() => selectArchetype(a.key)}
              title={archetypeDescriptions[a.key]}
              className={cx('min-h-8 border px-2 font-mono text-caption hover:bg-surface-2', highlight === a.key ? 'border-accent text-accent' : 'border-line text-muted')}
            >
              {a.name}
            </button>
          ))}
        </div>
        <Panel className="overflow-hidden">
          <StyleMap styles={s} season={season} league={league} focus={focus} onFocus={(k) => set('equipo', k)} highlight={highlight} />
          {focusTeam && (
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-line px-4 py-3 text-label">
              <span className="flex items-center gap-2 font-medium">
                <TeamBadge team={focusTeam.team} size={18} /> {tn(focusTeam.team)}
              </span>
              {focusRows.map((r) => (
                <span key={r.season} className="flex items-center gap-1.5 text-caption">
                  <span className="num text-subtle">{seasonLabel(r.season)}</span>
                  <span className="text-muted">{archetypeOf(s, r.archetype).name}</span>
                </span>
              ))}
              {focusNow && (
                <span className="flex items-center gap-1.5 text-caption">
                  <span className="text-subtle">ahora</span>
                  <span className="font-medium text-muted">{archetypeOf(s, focusNow.archetype).name}</span>
                </span>
              )}
              <Link
                to={`/equipos/${focusTeam.league}/${encodeURIComponent(focusTeam.team)}?tab=estilo`}
                className="ml-auto text-caption text-muted hover:text-fg"
              >
                Ver el equipo →
              </Link>
            </div>
          )}
        </Panel>
        <div className="mt-4">
          <ArchetypeCards
            s={s}
            season={season}
            league={league}
            selected={highlight}
            focus={focus}
            onSelect={(key) => {
              selectArchetype(key)
              mapAnchor.current?.scrollIntoView({ block: 'start' })
            }}
            onFocus={(key) => {
              set('equipo', key)
              mapAnchor.current?.scrollIntoView({ block: 'start' })
            }}
          />
        </div>
      </Chapter>

      <Chapter title="Cambios recientes">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {s.current
            .filter((c) => c.prev)
            .map((c) => ({ c, d: Math.hypot(c.pc1 - c.prev!.pc1, c.pc2 - c.prev!.pc2) }))
            .sort((a, b) => b.d - a.d)
            .slice(0, 9)
            .map(({ c, d }) => {
              const before = archetypeOf(s, c.prev!.archetype)
              const after = archetypeOf(s, c.archetype)
              const dx = c.pc1 - c.prev!.pc1
              const dy = c.pc2 - c.prev!.pc2
              const words = [
                Math.abs(dx) > 0.6 ? (dx > 0 ? 'más dominio' : 'menos dominio') : null,
                Math.abs(dy) > 0.6 ? (dy > 0 ? 'más juego por fuera y físico' : 'menos juego por fuera') : null,
              ].filter(Boolean)
              return (
                <button
                  key={c.team}
                  onClick={() => {
                    const p = new URLSearchParams(params)
                    p.delete('temporada')
                    p.set('liga', c.league)
                    p.set('equipo', `${c.league}|${c.team}`)
                    setParams(p, { replace: true })
                    window.scrollTo({ top: 0, behavior: 'smooth' })
                  }}
                  className="flex items-center gap-3 rounded-panel bg-surface-1 p-4 text-left transition-[background-color,transform] hover:bg-surface-2 active:scale-[0.99]"
                >
                  <TeamBadge team={c.team} size={30} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-label font-semibold">{tn(c.team)}</span>
                    <span className="block text-caption">
                      <span className="text-muted">{before.name}</span>
                      <span className="text-subtle"> → </span>
                      <span className="text-muted">{after.name}</span>
                    </span>
                    <span className="block text-micro text-subtle">
                      {words.length ? words.join(' · ') : 'mismo arquetipo, otro matiz'} · {c.this_season} partidos de 26/27{c.short_sample ? ' · muestra corta' : ''}
                    </span>
                  </span>
                  <span className="num text-caption text-muted">{num(d, 1)}</span>
                </button>
              )
            })}
        </div>
      </Chapter>

      <Chapter title="Huellas de estilo">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {s.archetypes
            .slice()
            .sort((a, b) => b.pc[0] - a.pc[0])
            .map((a) => (
              <div
                key={a.key}
                className="min-w-0 border border-line bg-surface-1 p-5"
              >
                <div className="flex items-baseline justify-between gap-2">
                  <h3 className="text-[17px] font-semibold">{a.name}</h3>
                  <span className="num text-caption text-subtle">{a.size} equipos-temp.</span>
                </div>
                <p className="mt-1 truncate text-caption text-muted" title={archetypeDescriptions[a.key]}>{archetypeDescriptions[a.key]}</p>
                <div className="mt-4">
                  <Fingerprint styles={s} values={a.centroid} color="var(--text-subtle)" />
                </div>
                <div className="mt-4 flex flex-wrap gap-1.5 border-t border-line pt-3">
                  {a.typical.slice(0, 5).map((t) => (
                    <button
                      key={`${t.team}${t.season}`}
                      onClick={() => {
                        const p = new URLSearchParams(params)
                        p.set('temporada', String(t.season))
                        p.set('liga', t.league)
                        p.set('equipo', `${t.league}|${t.team}`)
                        setParams(p, { replace: true })
                        window.scrollTo({ top: 0, behavior: 'smooth' })
                      }}
                      className="flex h-7 items-center gap-1.5 rounded-full bg-surface-2 px-2 text-caption text-muted transition-colors hover:bg-surface-3 hover:text-fg"
                    >
                      <TeamBadge team={t.team} size={14} />
                      {tn(t.team)} <span className="num text-subtle">{String(t.season % 100).padStart(2, '0')}</span>
                    </button>
                  ))}
                </div>
              </div>
            ))}
        </div>
      </Chapter>

      <Chapter title="Cambios entre temporadas">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {s.movers.slice(0, 8).map((mv) => {
            const a = archetypeOf(s, mv.archetypes[0])
            const b = archetypeOf(s, mv.archetypes[1])
            return (
              <Link
                key={`${mv.team}${mv.from}`}
                to={`/estilos?temporada=${mv.to}&liga=${mv.league}&equipo=${encodeURIComponent(`${mv.league}|${mv.team}`)}`}
                onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
                className="group rounded-panel bg-surface-1 p-4 transition-colors hover:bg-surface-2"
              >
                <div className="flex items-center gap-2">
                  <TeamBadge team={mv.team} size={20} />
                  <span className="truncate text-label font-semibold">{tn(mv.team)}</span>
                  <span className="num ml-auto text-micro text-subtle">{seasonLabel(mv.from)} → {String(mv.to % 100).padStart(2, '0')}</span>
                </div>
                <div className="my-2">
                  <MiniMove styles={s} move={mv} />
                </div>
                <div className="text-caption">
                  <span className="text-muted">{a.name}</span>
                  <span className="text-subtle"> → </span>
                  <span className="text-muted">{b.name}</span>
                </div>
                <div className="num text-micro text-subtle">desplazamiento {num(mv.distance, 1)}</div>
              </Link>
            )
          })}
        </div>
      </Chapter>

      <Chapter title="Perfil por liga">
        <Panel className="p-4">
          <LeagueAccents s={s} />
        </Panel>
      </Chapter>

      <Chapter title="Métricas por eje">
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {s.axes.map((ax) => {
            const items = Object.entries(ax.loadings).sort((a, b) => b[1] - a[1])
            const max = Math.max(...items.map(([, v]) => Math.abs(v)))
            return (
              <Panel key={ax.name}>
                <PanelHeader title={ax.name} sub={`${pct(ax.explained)} de la varianza`} />
                <ul className="space-y-1 p-4">
                  {items.map(([k, v]) => (
                    <li key={k} className="grid grid-cols-[120px_minmax(0,1fr)] items-center gap-3 text-caption">
                      <span className="truncate text-muted">{s.features.find((f) => f.key === k)?.label}</span>
                      <span className="relative h-1.5">
                        <span className="absolute -inset-y-0.5 left-1/2 w-px bg-line-strong" />
                        <span
                          className="seg absolute inset-y-0"
                          style={{ background: v >= 0 ? 'var(--accent)' : 'var(--text-subtle)', [v >= 0 ? 'left' : 'right']: '50%', width: `${(Math.abs(v) / max) * 50}%` }}
                        />
                      </span>
                    </li>
                  ))}
                </ul>
              </Panel>
            )
          })}
        </div>
      </Chapter>

    </>
  )
}
