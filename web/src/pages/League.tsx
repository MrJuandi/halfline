import { ArrowDown, ArrowUp } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { LeagueProjection } from "../components/league-projection"
import { Scatter, Legend } from '../components/charts'
import { PageHeader, useCrumbs } from '../components/shell'
import { cx, ErrorState, FormSquares, Panel, PanelHeader, Select, Skeleton, Tabs, TeamBadge } from '../components/ui'
import { api, useApi, useTeams, type LeagueCode, type Meta, type TableRow, teamName as tn } from '../lib/api'
import { LEAGUES, num, seasonLabel, signed } from '../lib/format'

/** Cuatro titulares de la temporada sacados de la tabla. */
function Headlines({ rows, league, season }: { rows: TableRow[]; league: string; season: number }) {
  const by = (f: (r: TableRow) => number) => [...rows].sort((a, b) => f(b) - f(a))[0]
  const leader = rows.find((r) => r.pos === 1) ?? rows[0]
  const lucky = by((r) => r.pts - r.xpts)
  const unlucky = by((r) => r.xpts - r.pts)
  const attack = by((r) => r.xg_for / Math.max(r.played, 1))
  const tiles = [
    { label: 'Líder', team: leader, value: `${leader.pts} pts`, sub: `${leader.won}-${leader.drawn}-${leader.lost} · ${num(leader.xpts, 1)} xPts`, tone: '' },
    { label: 'Por encima del xPts', team: lucky, value: signed(lucky.pts - lucky.xpts, 1), sub: `${lucky.pts} pts con ${num(lucky.xpts, 1)} esperados`, tone: 'text-pos' },
    { label: 'Por debajo del xPts', team: unlucky, value: signed(unlucky.pts - unlucky.xpts, 1), sub: `${unlucky.pts} pts con ${num(unlucky.xpts, 1)} esperados`, tone: 'text-neg' },
    { label: 'Mejor ataque por xG', team: attack, value: num(attack.xg_for / Math.max(attack.played, 1)), sub: 'xG por partido', tone: '' },
  ]
  return (
    <div className="-mx-4 mb-6 grid grid-cols-2 gap-y-2 xl:grid-cols-4">
      {tiles.map((t) => (
        <Link
          key={t.label}
          to={`/equipos/${league}/${encodeURIComponent(t.team.team)}?temporada=${season}`}
          className="group flex min-w-0 flex-col rounded-panel px-4 py-4 transition-[background-color,transform] hover:bg-surface-1 active:scale-[0.99]"
        >
          <span className="line-clamp-1 text-label text-muted">{t.label}</span>
          <span className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1">
            <TeamBadge team={t.team.team} size={32} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[16px] font-semibold tracking-[-0.01em]">{tn(t.team.team)}</span>
              <span className="hidden truncate text-caption text-muted tnum sm:block">{t.sub}</span>
            </span>
            <span className={cx('num w-full text-[22px] font-semibold tracking-[-0.03em] sm:ml-auto sm:w-auto sm:text-[26px]', t.tone)}>{t.value}</span>
          </span>
        </Link>
      ))}
    </div>
  )
}

type SortKey = 'pos' | 'pts' | 'xpts' | 'xg_for' | 'xg_against' | 'xg_diff' | 'gd'

const TABS = [
  { value: "clasificacion", label: "Clasificación" },
  { value: "proyeccion", label: "Proyección" },
  { value: "ataque-defensa", label: "Ataque y defensa" },
]

export default function League() {
  const { league = 'SP1' } = useParams() as { league: LeagueCode }
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const requestedTab = params.get("tab")
  const tab = TABS.find((t) => t.value === requestedTab)?.value ?? "clasificacion"
  const setParam = (key: string, value: string) => setParams((previous) => {
    const next = new URLSearchParams(previous)
    next.set(key, value)
    return next
  })
  const { data: meta } = useApi<Meta>(api.meta)
  const seasons = meta?.leagues.find((l) => l.code === league)?.seasons ?? []
  const season = Number(params.get('temporada')) || seasons.at(-1)
  const { data, error } = useApi<{ rows: TableRow[] }>(season && tab !== "proyeccion" ? api.table(league, season) : null)
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'pos', dir: 1 })
  const info = LEAGUES[league]
  const { crest } = useTeams()
  useCrumbs([{ label: info?.name ?? league }, { label: season ? seasonLabel(season) : '' }])

  const rows = useMemo(() => {
    if (!data) return []
    const r = [...data.rows]
    r.sort((a, b) => (a[sort.key] - b[sort.key]) * sort.dir)
    return r
  }, [data, sort])

  if (!info) return <ErrorState message="Esa liga no existe." hint="Las ligas disponibles son LaLiga, Premier League, Serie A, Bundesliga y Ligue 1." />

  const header = (k: SortKey, children: React.ReactNode, title?: string) => (
    <th scope="col" aria-sort={sort.key === k ? (sort.dir === 1 ? "ascending" : "descending") : undefined} className="px-2 py-2 text-right font-normal" title={title}>
      <button
        onClick={() => setSort((s) => ({ key: k, dir: s.key === k ? (-s.dir as 1 | -1) : k === 'pos' || k === 'xg_against' ? 1 : -1 }))}
        className={cx('inline-flex items-center gap-1 transition-colors hover:text-fg', sort.key === k && 'text-fg')}
      >
        {children}
        {sort.key === k && (sort.dir === 1 ? <ArrowUp size={11} /> : <ArrowDown size={11} />)}
      </button>
    </th>
  )

  const luck = (r: TableRow) => r.pts - r.xpts

  return (
    <>
      <PageHeader
        title={info.name}
        sub={tab !== "proyeccion" && season ? `Temporada ${seasonLabel(season)}` : undefined}
        actions={tab !== "proyeccion" &&
          <Select
            label="Temporada"
            value={season}
            onChange={(v) => setParam("temporada", v)}
            options={[...seasons].reverse().map((x) => ({ value: x, label: seasonLabel(x) }))}
          />
        }
      />
      <div className="mb-6"><Tabs id="league" panelId="league-panel" tabs={TABS} value={tab} onChange={(v) => setParam("tab", v)} /></div>
      <div id="league-panel" role="tabpanel" aria-labelledby={`league-tab-${tab}`}>
        {tab === "proyeccion" && <LeagueProjection key={league} league={league} />}
        {tab !== "proyeccion" && error && <ErrorState message="No se pudieron cargar los datos de la liga." />}
        {tab !== "proyeccion" && !error && data?.rows.length === 0 && <Panel className="p-6 text-label text-muted">Sin partidos en esta temporada</Panel>}
        {tab === "clasificacion" && !error && data?.rows.length !== 0 && (
          <div>
            {data && season ? <Headlines rows={data.rows} league={league} season={season} /> : <Skeleton className="mb-6 h-[104px] w-full rounded-panel" />}
            <Panel className="min-w-0 overflow-x-auto">
            <table className="w-full min-w-[760px] text-label">
              <thead className="border-b border-line text-caption text-muted">
                <tr>
                  {header("pos", "#")}
                  <th className="px-2 py-2 text-left font-normal">Equipo</th>
                  <th className="px-2 py-2 text-right font-normal">PJ</th>
                  <th className="px-2 py-2 text-right font-normal">G-E-P</th>
                  {header("gd", "DG")}
                  {header("pts", "Pts")}
                  {header("xpts", "xPts", "Puntos esperados según el xG de cada partido")}
                  <th className="px-2 py-2 text-right font-normal" title="Puntos reales menos esperados">Pts − xPts</th>
                  {header("xg_for", "xG")}
                  {header("xg_against", "xGA")}
                  {header("xg_diff", "xGD")}
                  <th className="px-3 py-2 text-left font-normal">Últimos 5</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {!data &&
                  Array.from({ length: 20 }).map((_, i) => (
                    <tr key={i}>
                      <td colSpan={12} className="px-3 py-2.5"><Skeleton className="h-4 w-full" /></td>
                    </tr>
                  ))}
                {rows.map((r) => {
                  const l = luck(r)
                  return (
                    <tr
                      key={r.team}
                      className="h-11 cursor-default transition-colors hover:bg-surface-2"
                    >
                      <td className="num relative w-10 px-2 text-right text-muted">
                        {/* Zona alta y zona baja: una marca de color al borde de la fila */}
                        {(r.pos <= 4 || r.pos > data!.rows.length - 3) && (
                          <span className={cx('absolute inset-y-2 left-0 w-[3px] rounded-r-full', r.pos <= 4 ? 'bg-accent' : 'bg-neg')} />
                        )}
                        {r.pos}
                      </td>
                      <td className="px-2">
                        <Link to={`/equipos/${league}/${encodeURIComponent(r.team)}?temporada=${season}`} className="inline-flex items-center gap-2.5 hover:underline">
                          <TeamBadge team={r.team} size={20} />
                          <span className="truncate font-medium">{tn(r.team)}</span>
                        </Link>
                      </td>
                      <td className="num px-2 text-right text-muted">{r.played}</td>
                      <td className="num px-2 text-right text-muted">{r.won}-{r.drawn}-{r.lost}</td>
                      <td className="num px-2 text-right text-muted">{signed(r.gd, 0)}</td>
                      <td className="num px-2 text-right font-semibold">{r.pts}</td>
                      <td className="num px-2 text-right text-muted">{num(r.xpts, 1)}</td>
                      <td className={cx('num px-2 text-right', Math.abs(l) >= 4 ? (l > 0 ? 'text-pos' : 'text-neg') : 'text-subtle')}>{signed(l, 1)}</td>
                      <td className="num px-2 text-right text-muted">{num(r.xg_for, 1)}</td>
                      <td className="num px-2 text-right text-muted">{num(r.xg_against, 1)}</td>
                      <td className="num px-2 text-right">{signed(r.xg_diff, 1)}</td>
                      <td className="px-3"><FormSquares form={r.form} size={15} /></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            </Panel>
          </div>
        )}
        {tab === "ataque-defensa" && !error && data?.rows.length !== 0 && (
          <Panel>
            <PanelHeader title="Ataque y defensa" sub="xG por partido" aside={<Legend items={[{ label: "Primeros cuatro", color: "var(--accent)" }]} />} />
            <div className="p-4">
              {data ? (
                <Scatter
                  points={data.rows.map((r) => ({
                    id: r.team,
                    label: tn(r.team),
                    x: r.xg_for / Math.max(r.played, 1),
                    y: r.xg_against / Math.max(r.played, 1),
                    highlight: r.pos <= 4,
                    image: crest(r.team),
                  }))}
                  xLabel="xG a favor"
                  yLabel="xG en contra"
                  invertY
                  height={420}
                  onSelect={(t) => navigate(`/equipos/${league}/${encodeURIComponent(t)}?temporada=${season}`)}
                />
              ) : (
                <Skeleton className="h-[420px] w-full" />
              )}
            </div>
          </Panel>
        )}
      </div>
    </>
  )
}
