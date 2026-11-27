import { ChevronDown } from 'lucide-react'
import { useId, useLayoutEffect, useRef } from 'react'
import { teamName as tn, type Upcoming } from '../lib/api'
import { dayKey, LEAGUES, LEAGUE_ORDER, longDay, pct, time } from '../lib/format'
import { biggestEdge } from '../lib/example'
import { isoDay, isDisagreement, jornadaRowId, OUTCOMES } from './jornada-data'
import { JornadaDetail } from './jornada-market'
import { JornadaProbBar } from './model-vs-market'
import { cx, Panel, TeamBadge } from './ui'

const dateParts = new Intl.DateTimeFormat('es-ES', { timeZone: 'UTC', weekday: 'short', month: 'short' })
const marketIndicator = 'El modelo se separa del mercado'

function UpcomingRow({ match, open, onToggle }: { match: Upcoming; open: boolean; onToggle: () => void }) {
  const detailId = useId()
  const { model, market } = match
  const showIndicator = model && market && isDisagreement(biggestEdge(model, market).delta)
  const largest = model ? Math.max(model.home, model.draw, model.away) : 0
  const modelLabel = model ? `Modelo: ${OUTCOMES.map(({ key, label }) => `${label} ${pct(model[key])}`).join(', ')}` : 'Sin pronóstico'

  return (
    <li className="min-w-0">
      <button
        id={jornadaRowId(match.espn_id)}
        type="button"
        aria-label={`${tn(match.home)} – ${tn(match.away)}, ${time(match.kickoff)}, ${LEAGUES[match.league].name}. ${modelLabel}${showIndicator ? `. ${marketIndicator}` : ''}`}
        aria-expanded={open}
        aria-controls={open ? detailId : undefined}
        onClick={onToggle}
        className={cx(
          'grid w-full min-w-0 scroll-mt-20 cursor-pointer grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)_16px] items-center gap-2 px-3 py-3 text-left hover:bg-surface-2 focus-visible:-outline-offset-2 sm:px-4 @[530px]:grid-cols-[54px_minmax(0,1fr)_minmax(0,1fr)_16px] @[530px]:gap-x-3',
          open && 'bg-surface-2',
        )}
      >
        <span aria-hidden="true" className="col-start-1 row-start-1 flex min-w-0 items-center gap-2 @[530px]:flex-col @[530px]:items-start @[530px]:gap-0">
          <span className="num text-label font-semibold">{time(match.kickoff)}</span>
          <span className="font-mono text-[10px] text-muted">{LEAGUES[match.league].short}</span>
        </span>
        <span aria-hidden="true" className="col-start-1 row-start-2 grid min-w-0 gap-1.5 @[530px]:col-start-2 @[530px]:row-start-1">
          {[match.home, match.away].map((team) => (
            <span key={team} className="flex min-w-0 items-center gap-1.5 text-label">
              <TeamBadge team={team} size={18} />
              <span title={tn(team)} className="truncate">{tn(team)}</span>
            </span>
          ))}
        </span>
        <span className="col-span-2 col-start-2 row-start-2 grid min-w-0 grid-cols-[minmax(0,1fr)_6px] items-center gap-x-2 @[530px]:col-span-1 @[530px]:col-start-3 @[530px]:row-start-1">
          {model ? (
            <>
              <span aria-hidden="true" className="col-start-1 row-start-1 mb-1.5 grid grid-cols-3 gap-1 text-center">
                {OUTCOMES.map(({ key, sign }) => (
                  <span key={key} className="grid justify-items-center">
                    <span className="num text-[10px] text-muted">{sign}</span>
                    <span className={cx('num whitespace-nowrap text-[16px] leading-tight @[530px]:text-[22px]', model[key] === largest ? 'font-semibold text-fg' : 'text-muted')}>{pct(model[key])}</span>
                  </span>
                ))}
              </span>
              {showIndicator && <span role="img" title={marketIndicator} aria-label={marketIndicator} className="col-start-2 row-start-1 size-[6px] bg-accent" style={{ borderRadius: '50%' }} />}
              <JornadaProbBar probs={model} className="seg col-start-1 row-start-2 h-1.5 gap-[6px]" />
            </>
          ) : <span className="text-micro text-muted">Sin pronóstico</span>}
        </span>
        <ChevronDown size={15} aria-hidden="true" className={cx('col-start-3 row-start-1 text-muted motion-safe:transition-transform @[530px]:col-start-4', open && 'rotate-180')} />
      </button>
      {open && <div id={detailId} className="bg-surface-2"><JornadaDetail match={match} /></div>}
    </li>
  )
}

type CalendarProps = {
  data: Upcoming[]
  keys: string[]
  league: string
  pickedDay: string | null
  pickedMatches: string[]
  onLeague: (league: string) => void
  onDay: (day: string) => void
  onToggle: (match: Upcoming, open: boolean) => void
}

export function JornadaCalendar({ data, keys, league, pickedDay, pickedMatches, onLeague, onDay, onToggle }: CalendarProps) {
  const strip = useRef<HTMLDivElement>(null)
  const gamesByDay = new Map(keys.map((key) => [key, [] as Upcoming[]]))
  for (const match of data) {
    if (league === 'all' || match.league === league) gamesByDay.get(dayKey(match.kickoff))?.push(match)
  }
  const days = [...gamesByDay.entries()]
  const peak = Math.max(1, ...days.map(([, matches]) => matches.length))
  const active = (pickedDay && gamesByDay.get(pickedDay)?.length ? pickedDay : days.find(([, matches]) => matches.length)?.[0]) ?? null
  const groups = new Map<string, Upcoming[]>()
  for (const match of (active && gamesByDay.get(active)) || []) {
    const hour = time(match.kickoff)
    const group = groups.get(hour)
    if (group) group.push(match)
    else groups.set(hour, [match])
  }

  useLayoutEffect(() => {
    const container = strip.current
    const selected = container?.querySelector('button[aria-pressed="true"]')
    if (!container || !selected) return
    const rail = container.getBoundingClientRect()
    const item = selected.getBoundingClientRect()
    if (item.left < rail.left) container.scrollLeft += item.left - rail.left
    if (item.right > rail.right) container.scrollLeft += item.right - rail.right
  }, [active])

  return (
    <Panel className="@container min-w-0">
      <header className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-3 py-3 sm:px-4">
        <h2 className="font-mono text-[16px] font-semibold">Calendario</h2>
        <div role="group" aria-label="Liga" className="ml-auto flex min-w-0 max-w-full flex-wrap justify-end border border-line font-mono text-[11px]">
          {(['all', ...LEAGUE_ORDER] as const).map((code) => (
            <button
              key={code}
              type="button"
              aria-pressed={league === code}
              onClick={() => onLeague(code)}
              className={cx('min-h-8 cursor-pointer border-r border-line px-1.5 last:border-r-0 hover:text-fg focus-visible:-outline-offset-2 sm:px-2.5', league === code ? 'bg-surface-3 text-fg' : 'text-muted')}
            >
              {code === 'all' ? 'Todas' : LEAGUES[code].short}
            </button>
          ))}
        </div>
      </header>
      <div ref={strip} role="group" aria-label="Días del calendario" className="flex min-w-0 overflow-x-auto overscroll-x-contain border-y border-line">
        {days.map(([key, matches], i) => {
          const parts = dateParts.formatToParts(new Date(isoDay(key)))
          const weekday = parts.find((part) => part.type === 'weekday')?.value.replace('.', '')
          const month = i === 0 || key.slice(5, 7) !== keys[i - 1].slice(5, 7)
            ? parts.find((part) => part.type === 'month')?.value.replace('.', '')
            : null
          const on = active === key
          const today = i === 0
          return (
            <button
              key={key}
              type="button"
              disabled={!matches.length}
              aria-current={today ? 'date' : undefined}
              aria-pressed={on}
              aria-label={`${today ? 'Hoy, ' : ''}${longDay(isoDay(key))}, ${matches.length} ${matches.length === 1 ? 'partido' : 'partidos'}`}
              onClick={() => onDay(key)}
              className={cx(
                'grid min-w-[53px] flex-1 basis-0 grid-rows-[auto_auto_auto] gap-1.5 border-r border-b-2 border-line px-1.5 pt-2 pb-1.5 text-left last:border-r-0 focus-visible:-outline-offset-2 enabled:cursor-pointer enabled:hover:bg-surface-2 disabled:opacity-45',
                on ? 'border-b-accent bg-surface-2 text-fg' : 'border-b-transparent text-muted',
              )}
            >
              <span className="flex items-baseline justify-between gap-0.5 font-mono text-[10px]">
                <span className="uppercase">{weekday}</span>
                {today && <span className="text-[9px] text-accent">Hoy</span>}
              </span>
              <span className="flex items-baseline gap-0.5">
                <span className="num text-[23px] leading-none">{Number(key.slice(-2))}</span>
                {month && <span className="font-mono text-[9px]">{month}</span>}
              </span>
              <span className="flex items-center gap-1.5">
                <span className="seg h-1.5 min-w-0 flex-1 bg-surface-3" aria-hidden="true">
                  <span className={cx('block h-full', on ? 'bg-accent' : 'bg-muted')} style={{ width: `${(matches.length / peak) * 100}%` }} />
                </span>
                <span className="num text-[11px] leading-none">{matches.length}</span>
              </span>
            </button>
          )
        })}
      </div>
      {active ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 sm:px-4">
            <h3 className="text-label font-semibold">{longDay(isoDay(active))}</h3>
            <span className="font-mono text-[10px] text-muted">Modelo 1X2</span>
          </div>
          <div className="divide-y divide-line-strong border-t border-line">
            {[...groups.entries()].map(([hour, matches]) => (
              <ul key={hour} aria-label={`Partidos de las ${hour}`} className="divide-y divide-line">
                {matches.map((match) => {
                  const open = pickedMatches.includes(match.espn_id)
                  return <UpcomingRow key={match.espn_id} match={match} open={open} onToggle={() => onToggle(match, !open)} />
                })}
              </ul>
            ))}
          </div>
        </>
      ) : <p className="px-4 py-8 text-label text-muted">Sin partidos programados</p>}
    </Panel>
  )
}
