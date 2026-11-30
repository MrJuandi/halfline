import { Link } from 'react-router-dom'
import { teamName as tn, type Upcoming } from '../lib/api'
import { day, pct } from '../lib/format'
import { biggestEdge } from '../lib/example'
import { ModelVsMarket } from './model-vs-market'
import { Panel, TeamBadge } from './ui'

export function JornadaDetail({ match }: { match: Upcoming }) {
  const scores = match.scorelines
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 border-t border-line p-3 sm:p-4 @[640px]:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <ModelVsMarket match={match} />
      <section className="min-w-0 border-t border-line pt-4 @[640px]:border-t-0 @[640px]:border-l @[640px]:pt-0 @[640px]:pl-4">
        <h4 className="font-mono text-label font-semibold">Marcadores</h4>
        {scores ? (
          <>
            <ul className="mt-2">
              {scores.top.slice(0, 3).map(({ score, p }) => (
                <li key={score} className="num grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 border-b border-line py-2 text-label">
                  <span>{score}</span>
                  <span className="seg h-1.5 bg-surface-3" aria-hidden="true">
                    <span className="block h-full bg-muted" style={{ width: `${p * 100}%` }} />
                  </span>
                  <span className="text-muted">{pct(p, 1)}</span>
                </li>
              ))}
            </ul>
            <dl className="mt-3 grid grid-cols-2 gap-2">
              <div>
                <dt className="text-[11px] text-muted">Más de 2,5 goles</dt>
                <dd className="num text-[18px]">{pct(scores.over25, 1)}</dd>
              </div>
              <div>
                <dt className="text-[11px] text-muted">Ambos marcan</dt>
                <dd className="num text-[18px]">{pct(scores.btts, 1)}</dd>
              </div>
            </dl>
          </>
        ) : <p className="mt-2 text-label text-muted">Sin pronóstico de goles</p>}
        {match.match_id && <Link to={`/partidos/${encodeURIComponent(match.match_id)}`} className="mt-3 inline-block text-label text-accent hover:underline">Ficha del partido</Link>}
      </section>
    </div>
  )
}

export function JornadaMarket({ data, onMatch }: { data: Upcoming[]; onMatch: (match: Upcoming) => void }) {
  const rows = data.flatMap((match) => {
    const { model, market } = match
    if (!model || !market) return []
    const { delta } = biggestEdge(model, market)
    return [{ match, delta }]
  }).sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta)).slice(0, 5)

  return (
    <Panel className="min-w-0">
      <h2 className="px-4 pt-4 pb-3 font-mono text-[16px] font-semibold">Modelo vs mercado</h2>
      {!rows.length && <p className="px-4 pb-4 text-label text-muted">Sin comparaciones disponibles</p>}
      <ul className="divide-y divide-line">
        {rows.map(({ match }) => (
          <li key={match.espn_id}>
            <button type="button" onClick={() => onMatch(match)} className="block w-full min-w-0 cursor-pointer px-4 py-3 text-left hover:bg-surface-2 focus-visible:-outline-offset-2">
              <span className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-label font-medium">
                <span className="flex items-center gap-1.5"><TeamBadge team={match.home} size={16} />{tn(match.home)}</span>
                <span className="text-subtle" aria-hidden="true">–</span>
                <span className="flex items-center gap-1.5"><TeamBadge team={match.away} size={16} />{tn(match.away)}</span>
              </span>
              <time dateTime={match.kickoff} className="mt-0.5 mb-2 block text-[11px] text-muted">{day(match.kickoff)}</time>
              <ModelVsMarket match={match} compact />
            </button>
          </li>
        ))}
      </ul>
    </Panel>
  )
}
