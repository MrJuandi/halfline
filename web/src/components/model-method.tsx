import { scaleLinear, scaleLog } from 'd3-scale'
import { curveMonotoneX, line } from 'd3-shape'
import { useId, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { api, teamName, useApiWithFixture, type LeagueCode, type ModelExplain as Explain, type Probs } from '../lib/api'
import { day, int, LEAGUE_ORDER, LEAGUES, pct, pp, seasonLabel, signed } from '../lib/format'
import { useWidth } from '../lib/hooks'
import { Legend } from './charts'
import { Badge, ErrorState, Panel, ProbBar, Select, Skeleton, TeamBadge } from './ui'

const SIDES = [
  { key: 'home', label: 'Local', color: 'var(--home)' },
  { key: 'draw', label: 'Empate', color: 'var(--draw)' },
  { key: 'away', label: 'Visitante', color: 'var(--away)' },
] as const
const loadFixture = () => import('../lib/fixtures/model').then((m) => m.modelExplainFixture)

function Step({ number, title, aside, children }: { number: number; title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <Panel className="grid gap-4 p-4 sm:p-5 lg:grid-cols-[minmax(0,172px)_minmax(0,1fr)] lg:gap-6">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 lg:block">
        <span className="num text-3xl font-semibold text-accent lg:text-4xl" aria-label={`Paso ${number}`}>{number}</span>
        <h2 className="text-h2 font-semibold lg:mt-2">{title}</h2>
        {aside && <div className="ml-auto lg:mt-4">{aside}</div>}
      </div>
      <div className="min-w-0">{children}</div>
    </Panel>
  )
}

function Ratings({ rows, params }: { rows: Explain['ratings'][LeagueCode]; params: Explain['params'] }) {
  const sorted = [...rows].sort((a, b) => b.rating - a.rating)
  const lo = Math.floor(Math.min(1450, ...sorted.map((t) => t.rating)) / 50) * 50 - 50
  const hi = Math.ceil(Math.max(1550, ...sorted.map((t) => t.rating)) / 50) * 50
  const x = (v: number) => ((v - lo) / (hi - lo)) * 100
  return (
    <>
      {sorted.length ? (
        <div className="grid grid-cols-[minmax(88px,1fr)_minmax(0,2fr)_52px] gap-x-2 gap-y-1 sm:gap-x-3">
          <div className="relative col-start-2 mb-1 flex h-5 items-start justify-between text-micro text-muted">
            <span className="num">{int(lo)}</span>
            <span className="num absolute -translate-x-1/2 text-fg" style={{ left: `${x(1500)}%` }}>{int(1500)}</span>
            <span className="num">{int(hi)}</span>
          </div>
          {sorted.map(({ team, rating }) => (
            <div key={team} className="col-span-3 grid grid-cols-subgrid items-center">
              <span className="flex min-w-0 items-center gap-2 text-caption" title={teamName(team)}>
                <TeamBadge team={team} size={16} /><span className="truncate">{teamName(team)}</span>
              </span>
              <span className="relative flex h-5 items-center" aria-hidden>
                <span className="h-2 rounded-r-sm bg-accent/65" style={{ width: `${x(rating)}%` }} />
                <span className="absolute -inset-y-0.5 w-px bg-fg/45" style={{ left: `${x(1500)}%` }} />
              </span>
              <span className="num text-right text-caption font-medium">{int(rating)}</span>
            </div>
          ))}
        </div>
      ) : <div className="text-label text-muted">Sin ratings</div>}
      <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-line pt-3">
        <code className="num text-caption">nuevo = actual + K·(resultado − esperado)</code>
        <Badge>K {int(params.k)}</Badge><Badge>Ventaja local {signed(params.home, 0)}</Badge>
      </div>
    </>
  )
}

type Squad = Explain['squad'][number]
const marketValueRating = (value: number, squad: Squad) => squad.slope * Math.log(value * 1e6) + squad.intercept

function SquadScatter({ squad, start }: { squad: Squad; start: number }) {
  const [ref, width] = useWidth<HTMLDivElement>()
  const [selected, setSelected] = useState<string | null>(null)
  const marker = useId()
  const height = 264
  const teams = squad.teams.flatMap((t) => {
    const rating = t.promoted ? t.start : t.rating
    return t.value_m > 0 && rating != null ? [{ ...t, plotRating: rating }] : []
  })
  const minimum = Math.min(250, ...teams.map((t) => t.value_m))
  const maximum = Math.max(1000, ...teams.map((t) => t.value_m))
  const x = scaleLog([minimum * 0.87, maximum * 1.15], [50, width - 18])
  const r1 = marketValueRating(minimum, squad)
  const r2 = marketValueRating(maximum, squad)
  const values = teams.map((t) => t.plotRating).concat(start, r1, r2)
  const y = scaleLinear([Math.min(...values) - 15, Math.max(...values) + 15], [height - 38, 16]).nice(4)
  const focus = teams.find((t) => t.team === selected)
  const ticks = [25, 50, 100, 250, 500, 1000, 2000].filter((v) => v >= minimum * 0.87 && v <= maximum * 1.15)
  if (!teams.length) return <div className="text-label text-muted">Sin valores de plantilla</div>
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap justify-between gap-2">
        <Legend items={[{ label: 'Ajuste', color: 'var(--accent)' }, { label: 'Ascendidos ↑', color: 'var(--accent)' }]} />
        <span className="num text-caption text-muted">{seasonLabel(squad.season)}</span>
      </div>
      <div ref={ref} style={{ height }}>
        {width > 100 && (
          <svg width={width} height={height} aria-label="Valor de plantilla y rating" role="group" className="block">
            <defs>
              <marker id={marker} viewBox="0 0 6 6" refX="5" refY="3" markerWidth="5" markerHeight="5" orient="auto">
                <path d="M0,0 L6,3 L0,6 Z" fill="var(--accent)" />
              </marker>
            </defs>
            <text x={50} y={10} fontSize={11} fill="var(--text-muted)">Rating</text>
            {y.ticks(4).map((v) => (
              <g key={v}>
                <line x1={50} x2={width - 18} y1={y(v)} y2={y(v)} stroke="var(--border)" />
                <text x={44} y={y(v) + 4} textAnchor="end" fontSize={10} fill="var(--text-muted)" className="num">{int(v)}</text>
              </g>
            ))}
            {ticks.map((v) => <text key={v} x={x(v)} y={height - 23} textAnchor="middle" fontSize={10} fill="var(--text-muted)" className="num">{int(v)}</text>)}
            <text x={width - 18} y={height - 5} textAnchor="end" fontSize={11} fill="var(--text-muted)">Valor (M€ · escala log)</text>
            <line x1={x(minimum)} x2={x(maximum)} y1={y(r1)} y2={y(r2)} stroke="var(--accent)" strokeWidth={1.6} />
            {teams.map((t) => (
              <g key={t.team} role="img" aria-label={`${teamName(t.team)} · ${int(t.value_m)} M€ · rating ${int(t.plotRating)}`} tabIndex={0}
                onFocus={() => setSelected(t.team)} onBlur={() => setSelected(null)}
                onPointerEnter={() => setSelected(t.team)} onPointerLeave={() => setSelected(null)}>
                {t.promoted && (
                  <line x1={x(t.value_m)} x2={x(t.value_m)} y1={y(start)} y2={y(t.plotRating)} stroke="var(--accent)" strokeWidth={1.5} markerEnd={`url(#${marker})`} />
                )}
                <circle cx={x(t.value_m)} cy={y(t.plotRating)} r={t.promoted ? 4 : 3.5} fill={t.promoted ? 'var(--accent)' : 'var(--text-muted)'} />
                <circle cx={x(t.value_m)} cy={y(t.plotRating)} r={9} fill="transparent" />
              </g>
            ))}
          </svg>
        )}
      </div>
      {focus && <div role="status" className="text-caption text-muted"><strong className="text-fg">{teamName(focus.team)}</strong> · <span className="num">{int(focus.value_m)} M€ · {int(focus.plotRating)}</span></div>}
      <ul className="flex flex-wrap gap-2">
        {teams.filter((t) => t.promoted).map((t) => <li key={t.team}><Badge>{teamName(t.team)} <span className="num">{int(start)} → {int(t.plotRating)}</span></Badge></li>)}
      </ul>
    </div>
  )
}

function ProbabilityCurve({ points, initial }: { points: Explain['curve']; initial: number }) {
  const [r, setR] = useState(Math.max(-400, Math.min(400, initial)))
  const [ref, width] = useWidth<HTMLDivElement>()
  const height = 222
  const sorted = [...points].sort((a, b) => a.r - b.r)
  if (!sorted.length) return <div className="text-label text-muted">Sin curva de probabilidad</div>
  const high = sorted.findIndex((p) => p.r >= r)
  const upper = high < 0 ? sorted.at(-1)! : sorted[high]
  const lower = high <= 0 ? upper : sorted[high - 1]
  const t = lower.r === upper.r ? 0 : (r - lower.r) / (upper.r - lower.r)
  const p = {
    home: lower.home + t * (upper.home - lower.home),
    draw: lower.draw + t * (upper.draw - lower.draw),
    away: lower.away + t * (upper.away - lower.away),
  }
  const x = scaleLinear([-400, 400], [43, width - 25])
  const y = scaleLinear([0, 1], [height - 28, 16])
  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1.8fr)_minmax(0,1fr)] xl:items-center">
      <div className="min-w-0">
        <div ref={ref} style={{ height }}>
          {width > 100 && (
            <svg width={width} height={height} role="img" aria-label="Curvas de probabilidad de local, empate y visitante">
              {[0, 0.25, 0.5, 0.75, 1].map((v) => (
                <g key={v}>
                  <line x1={43} x2={width - 25} y1={y(v)} y2={y(v)} stroke="var(--border)" />
                  <text x={37} y={y(v) + 4} textAnchor="end" fontSize={10} fill="var(--text-muted)" className="num">{pct(v)}</text>
                </g>
              ))}
              {[-400, -200, 0, 200, 400].map((v) => <text key={v} x={x(v)} y={height - 7} textAnchor="middle" fontSize={10} fill="var(--text-muted)" className="num">{v ? signed(v, 0) : 0}</text>)}
              {SIDES.map((side) => <path key={side.key} d={line<Explain['curve'][number]>().x((p) => x(p.r)).y((p) => y(p[side.key])).curve(curveMonotoneX)(sorted) ?? ''} stroke={side.color} strokeWidth={2} fill="none" />)}
              <line x1={x(r)} x2={x(r)} y1={y(0)} y2={y(1)} stroke="var(--text-muted)" strokeDasharray="2 3" />
              {SIDES.map((side) => <circle key={side.key} cx={x(r)} cy={y(p[side.key])} r={4} fill={side.color} stroke="var(--surface-1)" />)}
            </svg>
          )}
        </div>
        <label className="flex items-center gap-3 text-caption text-muted">
          Diferencia (r)
          <input type="range" min={-400} max={400} step={10} value={r} onChange={(e) => setR(e.target.valueAsNumber)} className="h-8 min-w-0 flex-1 accent-accent" />
          <span className="num w-9 text-right font-medium text-fg">{r ? signed(r, 0) : 0}</span>
        </label>
      </div>
      <div className="rounded-ctl bg-surface-2 p-3">
        <ProbBar probs={p} height={12} />
        <div className="mt-2 grid grid-cols-3 gap-2 text-caption text-muted">
          {SIDES.map((side) => (
            <div key={side.key} className="last:text-right nth-2:text-center">
              <div className="num text-lg font-semibold text-fg">{pct(p[side.key])}</div>{side.label}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

function Comparison({ example }: { example: NonNullable<Explain['example']> }) {
  const teams = [{ team: example.home, rating: example.rating_home }, { team: example.away, rating: example.rating_away }]
  const market = example.market
  const bar = (label: string, probs: Probs, muted = false) => (
    <div>
      <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-1 text-caption">
        <span className="font-medium text-muted">{label}</span>
        <span className="num" aria-label={SIDES.map((s) => `${s.label} ${pct(probs[s.key])}`).join(', ')}>{SIDES.map((s) => pct(probs[s.key])).join(' · ')}</span>
      </div>
      <ProbBar probs={probs} muted={muted} height={10} />
    </div>
  )
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
        {teams.slice(0, 1).map(({ team, rating }) => (
          <div key={team} className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1"><TeamBadge team={team} size={30} /><div className="min-w-0"><div className="text-label font-medium">{teamName(team)}</div><div className="num text-caption text-muted">{int(rating)}</div></div></div>
        ))}
        <Badge>r <span className="num">{signed(example.r, 0)}</span></Badge>
        {teams.slice(1).map(({ team, rating }) => (
          <div key={team} className="flex min-w-0 flex-row-reverse flex-wrap items-center gap-x-2 gap-y-1 text-right"><TeamBadge team={team} size={30} /><div className="min-w-0"><div className="text-label font-medium">{teamName(team)}</div><div className="num text-caption text-muted">{int(rating)}</div></div></div>
        ))}
      </div>
      <div className="flex items-baseline justify-between text-caption text-muted">
        <span>{day(example.kickoff)}</span>
        {example.match_id && <Link to={`/partidos/${encodeURIComponent(example.match_id)}`} className="text-accent hover:underline">Ficha</Link>}
      </div>
      {bar('Modelo', example.model)}
      {market ? (
        <>
          {bar('Mercado', market, true)}
          <dl className="grid grid-cols-3 gap-2 border-t border-line pt-3 text-caption text-muted" aria-label="Discrepancia por resultado">
            {SIDES.map((s) => <div key={s.key}><dt>{s.label}</dt><dd className="num mt-0.5 font-medium text-fg">{pp(example.model[s.key] - market[s.key], 1)}</dd></div>)}
          </dl>
        </>
      ) : <div className="text-label text-muted">Sin cuotas</div>}
    </div>
  )
}

export function ModelMethod() {
  const { data, error, isFixture, loading } = useApiWithFixture(api.modelExplain, loadFixture)
  const [league, setLeague] = useState<LeagueCode>('E0')
  if (error) return <ErrorState message="No se pudo cargar el funcionamiento del modelo." />
  if (loading) return <div className="space-y-4"><Skeleton className="h-[540px]" /><Skeleton className="h-[360px]" /><Skeleton className="h-[300px]" /><Skeleton className="h-[230px]" /></div>
  if (!data) return <Panel className="p-6 text-label text-muted">Método no disponible</Panel>
  const squad = [...data.squad].filter((s) => s.league === league).sort((a, b) => b.season - a.season)[0]
  return (
    <div className="space-y-4">
      {isFixture && <Badge tone="warn">ejemplo</Badge>}
      <Step number={1} title="Partidos → rating" aside={
        <Select label="Liga del modelo" value={league} onChange={(value) => setLeague(value as LeagueCode)} options={LEAGUE_ORDER.map((code) => ({ value: code, label: LEAGUES[code].name }))} />
      }>
        <Ratings rows={data.ratings[league] ?? []} params={data.params} />
      </Step>
      <Step number={2} title="Equipos ascendidos">
        {squad ? <SquadScatter key={league} squad={squad} start={data.params.start_new} /> : <div className="text-label text-muted">Sin valores de plantilla</div>}
      </Step>
      <Step number={3} title="Rating → probabilidad">
        <ProbabilityCurve points={data.curve} initial={data.example?.r ?? 0} />
      </Step>
      <Step number={4} title="Frente al mercado">
        {data.example ? <Comparison example={data.example} /> : <div className="text-label text-muted">Sin partido de referencia</div>}
      </Step>
    </div>
  )
}
