import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { JornadaCalendar } from '../components/jornada-calendar'
import { calendarKeys, jornadaRowId } from '../components/jornada-data'
import { JornadaDisagreements, MarketSource } from '../components/jornada-market'
import { PageHeader, useCrumbs } from '../components/shell'
import { Badge, cx, ErrorState, Panel, PanelHeader, ProbBar, Skeleton, TeamBadge } from '../components/ui'
import { api, prefetch, useApi, useApiWithFixture, type MatchSummary, type Meta, type Upcoming, teamName as tn } from '../lib/api'
import { dayKey, LEAGUE_ORDER, LEAGUES, longDay, pct, relativeDays, time } from '../lib/format'

const loadUpcoming = import.meta.env.DEV ? () => import("../lib/fixtures/match").then((m) => m.getUpcomingFixture()) : undefined

/* ---------------------------------------------------------------- partido destacado */

function useNow(everyMs = 30_000) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), everyMs)
    return () => clearInterval(id)
  }, [everyMs])
  return now
}

function countdown(iso: string, now: number) {
  const ms = Date.parse(iso) - now
  if (ms <= 0) return 'en juego'
  const h = Math.floor(ms / 3_600_000)
  const min = Math.floor((ms % 3_600_000) / 60_000)
  if (h >= 48) return `en ${Math.round(h / 24)} días`
  return h ? `en ${h} h ${min} min` : `en ${min} min`
}

function NextMatch({ m, now }: { m: Upcoming; now: number }) {
  const { model, market } = m
  const parts = [
    { k: 'home' as const, label: tn(m.home), color: 'text-home' },
    { k: 'draw' as const, label: 'Empate', color: 'text-draw' },
    { k: 'away' as const, label: tn(m.away), color: 'text-away' },
  ]
  return (
    <Panel className="relative overflow-hidden p-5 md:p-7">
      <div className="flex flex-wrap items-center justify-between gap-3 text-label text-muted">
        <span>
          Siguiente partido · {LEAGUES[m.league].name} · {relativeDays(m.kickoff)}, {time(m.kickoff)}
        </span>
        <span className="num bg-accent-soft px-2.5 py-1 font-medium text-accent">{countdown(m.kickoff, now)}</span>
      </div>
      <div className="mt-6 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-4">
        <div className="flex min-w-0 flex-col items-start gap-3 md:flex-row md:items-center">
          <TeamBadge team={m.home} size={56} />
          <span className="max-w-full wrap-break-word text-[18px] leading-tight font-semibold tracking-[-0.02em] md:min-w-0 md:text-[26px]">{tn(m.home)}</span>
        </div>
        <span className="text-[15px] text-subtle">vs</span>
        <div className="flex min-w-0 flex-col items-end gap-3 md:flex-row-reverse md:items-center">
          <TeamBadge team={m.away} size={56} />
          <span className="max-w-full wrap-break-word text-right text-[18px] leading-tight font-semibold tracking-[-0.02em] md:min-w-0 md:text-[26px]">{tn(m.away)}</span>
        </div>
      </div>
      <div className="mt-5 space-y-2.5">
        {model && (
          <div>
            <div className="font-mono text-[11px] text-muted">Modelo</div>
            <div className="mt-1 mb-2 grid grid-cols-3 gap-2">
              {parts.map((p, i) => (
                <div key={p.k} className={cx('min-w-0', i === 1 && 'text-center', i === 2 && 'text-right')}>
                  <div className={cx('num text-[24px] leading-tight font-semibold tracking-[-0.03em] sm:text-[32px]', p.color)}>{pct(model[p.k])}</div>
                  <div className="truncate text-label text-muted">{p.label}</div>
                </div>
              ))}
            </div>
            <ProbBar probs={model} height={10} />
          </div>
        )}
        {market ? (
          <div>
            <div className="mb-1.5 flex items-center gap-2 font-mono text-[11px] text-muted">
              Mercado <MarketSource source={m.market_source} />
            </div>
            <div role="img" aria-label={`Mercado: local ${pct(market.home)}, empate ${pct(market.draw)}, visitante ${pct(market.away)}`}>
              <ProbBar probs={market} height={10} muted />
            </div>
          </div>
        ) : <div className="font-mono text-[11px] text-muted">Sin mercado todavía</div>}
      </div>
    </Panel>
  )
}

/** Partidos por liga en los próximos días: cuánto fútbol queda por delante. */
function Ahead({ data }: { data: Upcoming[] }) {
  const counts = LEAGUE_ORDER.map((c) => ({ c, n: data.filter((m) => m.league === c).length }))
  const max = Math.max(1, ...counts.map((x) => x.n))
  return (
    <Panel className="flex flex-col p-5 md:p-7">
      <h2 className="font-mono text-label text-muted">Próximas dos semanas</h2>
      <div className="num mt-1 text-[48px] leading-[52px] font-semibold tracking-[-0.04em]">{data.length}</div>
      <div className="text-label text-muted">partidos en cinco ligas</div>
      <ul className="mt-auto space-y-2.5 pt-6">
        {counts.map(({ c, n }) => (
          <li key={c} className="grid grid-cols-[104px_minmax(0,1fr)_28px] items-center gap-3 text-label">
            <span className="truncate text-muted">{LEAGUES[c].name}</span>
            <span className="seg h-2 bg-surface-3">
              <span className="block h-full bg-muted" style={{ width: `${(n / max) * 100}%` }} />
            </span>
            <span className="num text-right">{n}</span>
          </li>
        ))}
      </ul>
    </Panel>
  )
}

function RecentResults({ matches }: { matches: MatchSummary[] }) {
  return (
    <Panel>
      <PanelHeader
        title="Resultados recientes"
        aside={
          <Link to="/partidos" className="text-label text-muted transition-colors hover:text-fg">
            Ver todos
          </Link>
        }
      />
      {!matches.length && <div className="px-5 pb-5 text-label text-muted">Sin resultados</div>}
      <ul className="px-2 pb-2">
        {matches.slice(0, 8).map((m) => {
          const hw = m.home_goals > m.away_goals
          const aw = m.away_goals > m.home_goals
          return (
            <li key={m.match_id}>
              <Link
                to={`/partidos/${m.match_id}`}
                onMouseEnter={() => prefetch(api.match(m.match_id))}
                className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 rounded-[10px] px-3 py-2 text-label transition-colors hover:bg-surface-2"
              >
                <span className={cx('flex min-w-0 items-center justify-end gap-2', hw ? 'font-medium text-fg' : 'text-muted')}>
                  <span className="truncate">{tn(m.home)}</span>
                  <TeamBadge team={m.home} size={16} />
                </span>
                <span className="num rounded-[6px] bg-surface-3 px-2 py-0.5 text-center font-semibold">
                  {m.home_goals}–{m.away_goals}
                </span>
                <span className={cx('flex min-w-0 items-center gap-2', aw ? 'font-medium text-fg' : 'text-muted')}>
                  <TeamBadge team={m.away} size={16} />
                  <span className="truncate">{tn(m.away)}</span>
                </span>
              </Link>
            </li>
          )
        })}
      </ul>
    </Panel>
  )
}

export default function Today() {
  const now = useNow()
  const { data: meta } = useApi<Meta>(api.meta)
  const season = meta?.leagues[0]?.seasons.at(-1)
  const { data: recent, error: recentError } = useApi<MatchSummary[]>(season ? api.matches({ season, limit: 60 }) : null)
  const { data: upcoming, error, loading, isFixture } = useApiWithFixture(api.upcoming(21), loadUpcoming)
  const [params, setParams] = useSearchParams()
  const jumpToMatch = useRef<string | null>(null)
  useCrumbs([{ label: 'Jornada' }])

  const nowIso = new Date(now).toISOString()
  const keys = calendarKeys(dayKey(nowIso))
  const horizon = new Set(keys)
  const calendarData = (upcoming ?? []).filter((match) => horizon.has(dayKey(match.kickoff)))
  const leagueParam = params.get('liga')
  const league = LEAGUE_ORDER.find((code) => code === leagueParam) ?? 'all'
  const pickedDay = params.get('dia')
  const pickedMatches = params.getAll('partido')

  const updateParams = (updates: Record<string, string | string[] | null>) => {
    const next = new URLSearchParams(params)
    for (const [key, value] of Object.entries(updates)) {
      next.delete(key)
      if (Array.isArray(value)) value.forEach((item) => next.append(key, item))
      else if (value !== null) next.set(key, value)
    }
    setParams(next, { replace: true })
  }

  const goToMatch = (match: Upcoming) => {
    jumpToMatch.current = match.espn_id
    const matchDay = dayKey(match.kickoff)
    const keepOpen = pickedDay === matchDay && (league === 'all' || league === match.league)
    updateParams({
      liga: league === match.league ? league : null,
      dia: matchDay,
      partido: keepOpen ? [...new Set([...pickedMatches, match.espn_id])] : match.espn_id,
    })
  }

  const toggleMatch = (match: Upcoming, open: boolean) => {
    const matchDay = dayKey(match.kickoff)
    const others = pickedDay === matchDay ? pickedMatches.filter((id) => id !== match.espn_id) : []
    updateParams({ dia: matchDay, partido: open ? [...others, match.espn_id] : others })
  }

  useEffect(() => {
    const matchId = jumpToMatch.current
    if (!matchId || !params.getAll('partido').includes(matchId)) return
    const row = document.getElementById(jornadaRowId(matchId))
    if (!row) return
    jumpToMatch.current = null
    row.focus({ preventScroll: true })
    row.scrollIntoView({ block: 'start' })
  }, [params])

  return (
    <>
      <PageHeader title="Jornada" actions={isFixture && <Badge tone="warn">ejemplo</Badge>} sub={longDay(nowIso)} />
      <div className="flex min-w-0 flex-col gap-6">
        {(loading || Boolean(upcoming?.length)) && (
          <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
            {upcoming?.[0] ? <NextMatch m={upcoming[0]} now={now} /> : <Skeleton className="h-[300px] w-full" />}
            {upcoming ? <Ahead data={calendarData} /> : <Skeleton className="h-[300px] w-full" />}
          </div>
        )}
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] items-start gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
          {loading ? <Skeleton className="h-[480px] w-full" /> : error ? <ErrorState message="No se pudo cargar el calendario." /> : (
            <JornadaCalendar
              data={calendarData}
              keys={keys}
              league={league}
              pickedDay={pickedDay}
              pickedMatches={pickedMatches}
              onLeague={(next) => updateParams({ liga: next === 'all' ? null : next, partido: null })}
              onDay={(day) => updateParams({ dia: day, partido: null })}
              onToggle={toggleMatch}
            />
          )}
          <div className="flex min-w-0 flex-col gap-6">
            {loading ? <Skeleton className="h-80 w-full" /> : !error && <JornadaDisagreements data={calendarData} onMatch={goToMatch} />}
            {recent ? <RecentResults matches={recent} /> : recentError ? <ErrorState message="Resultados no disponibles." /> : <Skeleton className="h-80 w-full" />}
          </div>
        </div>
      </div>
    </>
  )
}
