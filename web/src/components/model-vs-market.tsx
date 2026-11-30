import { teamName, type Probs, type Upcoming } from '../lib/api'
import { biggestEdge } from '../lib/example'
import { pct } from '../lib/format'
import { OUTCOMES } from './jornada-data'
import { cx } from './ui'

function comparisonText(match: Upcoming) {
  const { model, market } = match
  if (!market) return 'Sin mercado todavía.'
  if (!model) return 'Sin pronóstico del modelo.'

  const { side, delta } = biggestEdge(model, market)
  if (Math.abs(delta) + Number.EPSILON < 0.05) return 'Modelo y mercado coinciden.'

  const direction = delta > 0 ? 'más' : 'menos'
  const result = side === 'draw'
    ? `el empate ${direction} probable`
    : `al ${teamName(match[side])} con ${direction} opciones`
  return `El modelo ve ${result} que el mercado: ${pct(model[side])} frente a ${pct(market[side])}.`
}

function segmentWidths(probs: Probs) {
  const sum = probs.home + probs.draw + probs.away
  return OUTCOMES.map(({ key }) => `minmax(0, ${probs[key] / (sum || 1)}fr)`).join(' ')
}

export function JornadaProbBar({ probs, labels, muted, className }: {
  probs: Probs
  labels?: boolean
  muted?: boolean
  className: string
}) {
  return (
    <span aria-hidden="true" className={cx('grid', className)} style={{ gridTemplateColumns: segmentWidths(probs) }}>
      {OUTCOMES.map(({ key }) => (
        <span
          key={key}
          className={cx('@container/segment grid min-w-0 place-items-center overflow-hidden',
            muted ? 'text-fg' : key === 'draw' ? 'text-[light-dark(black,white)]' : 'text-black')}
          style={{ background: muted ? `color-mix(in srgb, var(--${key}) 45%, transparent)` : `var(--${key})` }}
        >
          {labels && probs[key] >= 0.12 && (
            <span className="hidden font-sans text-[11px] font-semibold whitespace-nowrap @min-[25px]/segment:block">{pct(probs[key])}</span>
          )}
        </span>
      ))}
    </span>
  )
}

export function ModelVsMarket({ match, compact = false }: { match: Upcoming; compact?: boolean }) {
  const { model, market, market_source } = match
  const source = market && market_source ? (market_source === 'casas' ? 'Casas' : 'Polymarket') : null
  const names = { home: teamName(match.home), draw: 'Empate', away: teamName(match.away) }
  const headerProbs = model ?? market
  const rows = [
    { label: 'Modelo', probs: model, muted: false },
    { label: 'Mercado', probs: market, muted: true },
  ]

  return (
    <span className="block min-w-0">
      <span className={cx('grid items-center gap-x-2 gap-y-1.5', source
        ? 'grid-cols-[48px_minmax(0,1fr)_auto]'
        : 'grid-cols-[48px_minmax(0,1fr)]')}>
        {!compact && headerProbs && (
          <span aria-hidden="true" className="col-start-2 grid min-w-0 items-end gap-0.5 text-center text-[11px] leading-tight text-muted" style={{ gridTemplateColumns: segmentWidths(headerProbs) }}>
            {OUTCOMES.map(({ key }) => (
              <span key={key} title={names[key]} className="@container/label min-w-0">
                <span className="block truncate @min-[90px]/label:line-clamp-2 @min-[90px]/label:whitespace-normal">
                  {names[key]}
                </span>
              </span>
            ))}
          </span>
        )}
        {rows.map(({ label, probs, muted }) => probs && (
          <span key={label} className="col-span-full grid grid-cols-subgrid items-center font-mono text-[10px] leading-none text-muted">
            <span aria-hidden="true">{label}</span>
            <span
              role="img"
              aria-label={`${label}${muted && source ? ` (${source})` : ''}: ${OUTCOMES.map(({ key }) => `${names[key]} ${pct(probs[key])}`).join(', ')}`}
            >
              <JornadaProbBar probs={probs} labels={!compact} muted={muted} className={cx('gap-0.5', compact ? 'h-2' : 'h-[18px]')} />
            </span>
            {muted && source && <span aria-hidden="true" className="font-sans text-[11px]">{source}</span>}
          </span>
        ))}
      </span>
      <span className={cx('mt-2 block font-sans text-fg', compact ? 'text-[13px] leading-[18px]' : 'text-body')}>
        {comparisonText(match)}
      </span>
    </span>
  )
}
