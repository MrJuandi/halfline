import type { CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { teamName as tn, type Probs, type Upcoming } from '../lib/api'
import { pct, pp } from '../lib/format'
import { biggestEdge } from '../lib/example'
import { isDisagreement, OUTCOMES } from './jornada-data'
import { cx, Panel, TeamBadge } from './ui'

const points = (delta: number) => pp(delta, delta !== 0 && Math.abs(delta) < 0.01 ? 1 : 0).replace('pp', 'pts')

export function MarketSource({ source }: { source: Upcoming['market_source'] }) {
  if (!source) return null
  return <span className="inline-block border border-line-strong px-1 py-0.5 font-mono text-[9px] leading-tight text-muted">{source === 'casas' ? 'Casas' : 'Polymarket'}</span>
}

function OutcomeBar({ probability, side, muted = false }: { probability: number; side: keyof Probs; muted?: boolean }) {
  return (
    <div className="space-y-1.5">
      <span className="num">{pct(probability)}</span>
      <div className="h-1 bg-surface-3" aria-hidden="true">
        <div className="h-full" style={{ width: `${probability * 100}%`, background: `var(--${side})`, opacity: muted ? 0.45 : 1 }} />
      </div>
    </div>
  )
}

function Comparison({ match }: { match: Upcoming }) {
  const { model, market } = match
  const edge = model && market ? biggestEdge(model, market) : null
  const digits = model && market && edge && pct(model[edge.side]) === pct(market[edge.side]) ? 1 : 0

  return (
    <section className="min-w-0">
      <h4 className="font-mono text-label font-semibold">Modelo y mercado</h4>
      {!market && <p className="mt-2 font-mono text-[11px] text-muted">Sin mercado todavía</p>}
      {market && !model && <p className="mt-2 font-mono text-[11px] text-muted">Sin pronóstico del modelo</p>}
      {model && market && edge && (
        <p className="mt-2 font-mono text-[11px] leading-relaxed text-muted">
          {edge.delta === 0
            ? 'El modelo y el mercado coinciden en los tres resultados.'
            : `El modelo ve ${edge.delta > 0 ? 'más' : 'menos'} probable ${edge.side === 'draw' ? 'el empate' : `que gane ${tn(match[edge.side])}`}: ${pct(model[edge.side], digits)} frente al ${pct(market[edge.side], digits)} del mercado.`}
        </p>
      )}
      {(model || market) && (
        <table className="mt-3 w-full table-fixed text-left text-label">
          <colgroup><col className="w-[29%]" /><col className="w-[25%]" /><col className="w-[25%]" /><col className="w-[21%]" /></colgroup>
          <thead className="font-mono text-[10px] text-muted">
            <tr>
              <th scope="col"><span className="sr-only">Resultado</span></th>
              <th scope="col" className="pb-2 pl-2 align-top font-normal">Modelo</th>
              <th scope="col" className="pb-2 pl-2 align-top font-normal">
                Mercado
                {market && <span className="mt-1 block"><MarketSource source={match.market_source} /></span>}
              </th>
              <th scope="col" className="pb-2 text-right align-top font-normal">Diferencia</th>
            </tr>
          </thead>
          <tbody>
            {OUTCOMES.map(({ key, label }) => {
              const delta = model && market ? model[key] - market[key] : null
              const team = key === 'draw' ? null : tn(match[key])
              return (
                <tr key={key} className="border-t border-line">
                  <th scope="row" className="py-2 align-top font-medium">
                    {label}
                    {team && <span className="block wrap-break-word text-[11px] font-normal leading-tight text-muted">{team}</span>}
                  </th>
                  <td className="py-2 pl-2 align-top">{model ? <OutcomeBar side={key} probability={model[key]} /> : '—'}</td>
                  <td className="py-2 pl-2 align-top">{market ? <OutcomeBar side={key} probability={market[key]} muted /> : '—'}</td>
                  <td className={cx('num py-2 text-right align-top whitespace-nowrap', delta !== null && isDisagreement(delta) ? 'text-accent' : 'text-muted')}>{delta === null ? '—' : points(delta)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
    </section>
  )
}

export function JornadaDetail({ match }: { match: Upcoming }) {
  const scores = match.scorelines
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 border-t border-line p-3 sm:p-4 @[640px]:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <Comparison match={match} />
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

export function JornadaDisagreements({ data, onMatch }: { data: Upcoming[]; onMatch: (match: Upcoming) => void }) {
  const rows = data.flatMap((match) => {
    const { model, market } = match
    if (!model || !market) return []
    const { side, delta } = biggestEdge(model, market)
    return [{ match, side, delta, model: model[side], market: market[side] }]
  }).sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta)).slice(0, 5)

  return (
    <Panel className="min-w-0">
      <h2 className="px-4 pt-4 pb-3 font-mono text-[16px] font-semibold">Donde discrepan</h2>
      {!rows.length && <p className="px-4 pb-4 text-label text-muted">Sin comparaciones disponibles</p>}
      <ul className="divide-y divide-line">
        {rows.map(({ match, side, delta, model, market }) => (
          <li key={match.espn_id}>
            <button type="button" onClick={() => onMatch(match)} className="block w-full min-w-0 cursor-pointer px-4 py-3 text-left hover:bg-surface-2 focus-visible:-outline-offset-2">
              <span className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 text-label">
                <span className="flex min-w-0 items-center gap-1.5"><TeamBadge team={match.home} size={16} /><span className="truncate">{tn(match.home)}</span></span>
                <span className="text-subtle" aria-hidden="true">–</span>
                <span className="flex min-w-0 items-center gap-1.5"><TeamBadge team={match.away} size={16} /><span className="truncate">{tn(match.away)}</span></span>
              </span>
              <span className="mt-1.5 block text-[11px] text-muted">
                {side === 'draw' ? 'Empate' : `Gana ${tn(match[side])}`} · modelo <span className="num">{pct(model)}</span> · mercado <span className="num">{pct(market)}</span>
              </span>
              <span className="mt-1.5 grid grid-cols-[minmax(0,1fr)_60px] items-center gap-2">
                <span aria-hidden="true" className="relative mx-1 h-px bg-line-strong" style={{ '--outcome': `var(--${side})` } as CSSProperties}>
                  <span className="absolute top-1/2 size-[9px] -translate-1/2 border border-[var(--outcome)] bg-surface-1" style={{ left: `${market * 100}%`, borderRadius: '50%' }} />
                  <span className="absolute top-1/2 size-[5px] -translate-1/2 bg-[var(--outcome)]" style={{ left: `${model * 100}%`, borderRadius: '50%' }} />
                </span>
                <span className={cx('num text-right whitespace-nowrap text-label', isDisagreement(delta) ? 'text-accent' : 'text-muted')}>{points(delta)}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </Panel>
  )
}
