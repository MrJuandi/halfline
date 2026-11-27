import { scaleLinear } from 'd3-scale'
import { useMemo, useState } from 'react'
import type { ArchetypeKey, StyleCurrent, Styles, StyleTeam } from '../lib/api'
import { teamCrest, teamName as tn } from '../lib/api'
import { LEAGUES, seasonLabel } from '../lib/format'
import { MapLabels } from './map-layout'
import { useMapWidth } from './use-map-width'

export function archetypeOf(s: Styles, key: ArchetypeKey) {
  return s.archetypes.find((a) => a.key === key)!
}

function isCurrent(team: StyleTeam): team is StyleCurrent {
  return 'prev' in team
}

/** Escalas comunes a todos los mapas para que las posiciones sean comparables. */
export function useExtent(s: Styles) {
  return useMemo(() => {
    const xs = s.teams.map((t) => t.pc1)
    const ys = s.teams.map((t) => t.pc2)
    const pad = (a: number[]) => [Math.min(...a) - 0.6, Math.max(...a) + 0.6] as [number, number]
    return { x: pad(xs), y: pad(ys) }
  }, [s])
}

/* ---------------------------------------------------------------- mapa principal */

export function StyleMap({
  styles,
  season,
  league,
  focus,
  onFocus,
  height: maxHeight = 560,
  highlight = null,
}: {
  styles: Styles
  season: number | 'now'
  league: string
  focus: string | null
  onFocus: (key: string | null) => void
  height?: number
  highlight?: ArchetypeKey | null
}) {
  const [ref, width] = useMapWidth<HTMLDivElement>()
  const [hovered, setHovered] = useState<StyleTeam | null>(null)
  const [quadrant, setQuadrant] = useState<number | null>(null)
  const ext = useExtent(styles)
  const isNow = season === 'now'
  const compact = width < 560
  const all = league === 'all'
  const height = compact ? Math.min(maxHeight, 445) : maxHeight
  const left = compact ? 12 : 24
  const right = width - left
  const top = 33
  const bottom = height - 33
  const pool = isNow ? styles.current : styles.teams.filter((t) => t.season === season)
  const visible = pool.filter((t) => all || t.league === league)
  const hover = hovered && visible.includes(hovered) ? hovered : null
  const teamKey = (t: StyleTeam) => `${t.league}|${t.team}`
  const isHighlighted = (t: StyleTeam) => t.archetype === highlight || teamKey(t) === focus
  const span = (vals: number[], full: [number, number]): [number, number] => {
    if (!vals.length) return full
    const lo = Math.min(0, ...vals)
    const hi = Math.max(0, ...vals)
    const pad = Math.max((hi - lo) * 0.12, 0.6)
    return [lo - pad, hi + pad]
  }
  const x = scaleLinear().domain(span(visible.map((t) => t.pc1), ext.x)).range([left, right])
  const y = scaleLinear().domain(span(visible.map((t) => t.pc2), ext.y)).range([bottom - 18, top + 18])
  const cx0 = x(0)
  const cy0 = y(0)
  const focusTeam = focus
    ? [
        ...styles.teams.filter((t) => teamKey(t) === focus).sort((a, b) => a.season - b.season),
        ...(isNow ? styles.current.filter((t) => teamKey(t) === focus) : []),
      ]
    : []
  const badge = compact ? 20 : 27
  const quadrants = [
    { x: left, y: top, w: cx0 - left, h: cy0 - top, title: 'Directos y físicos' },
    { x: cx0, y: top, w: right - cx0, h: cy0 - top, title: compact ? 'Dominan el área' : 'Dominan y cargan el área' },
    { x: left, y: cy0, w: cx0 - left, h: bottom - cy0, title: compact ? 'Repliegue' : 'Repliegue y sufrimiento' },
    { x: cx0, y: cy0, w: right - cx0, h: bottom - cy0, title: 'Dominan con el pase' },
  ]
  const groups = styles.archetypes.flatMap((a) => {
    if (highlight && a.key !== highlight) return []
    const teams = visible.filter((t) => t.archetype === a.key)
    if (teams.length === 0) return []
    return [{
      id: a.key,
      name: a.name,
      x: x(teams.reduce((sum, t) => sum + t.pc1, 0) / teams.length),
      y: y(teams.reduce((sum, t) => sum + t.pc2, 0) / teams.length) - (all && !highlight ? 9 : 25),
    }]
  })
  const ordered = visible.slice().sort((a, b) => Number(isHighlighted(a)) - Number(isHighlighted(b)))
  const trail = isNow && !focus && hover && isCurrent(hover) ? hover.prev : null

  function marker(t: StyleTeam, crestVisible: boolean, active: boolean) {
    const ink = active ? 'var(--accent)' : 'var(--border-strong)'
    if (!crestVisible) return <circle r={3.4} fill={ink} />
    const crest = teamCrest(t.team)
    return (
      <>
        <circle r={badge / 2 + 2} fill="var(--surface-1)" stroke={ink} strokeWidth={active ? 1.8 : 1} />
        {crest ? <image href={crest} x={-badge / 2 + 2} y={-badge / 2 + 2} width={badge - 4} height={badge - 4} /> : <circle r={3} fill={ink} />}
      </>
    )
  }

  return (
    <div ref={ref} className="relative w-full select-none" style={{ height }}>
      {width > 0 && (
        <svg
          width={width}
          height={height}
          className="block"
          aria-label="Mapa de estilos de los equipos"
          onClick={() => onFocus(null)}
          onPointerMove={(e) => {
            const rect = e.currentTarget.getBoundingClientRect()
            const px = e.clientX - rect.left
            const py = e.clientY - rect.top
            setQuadrant(e.pointerType !== 'mouse' || px < left || px > right || py < top || py > bottom ? null : (px >= cx0 ? 1 : 0) + (py >= cy0 ? 2 : 0))
          }}
          onPointerLeave={() => setQuadrant(null)}
        >
          {quadrant !== null && (
            <rect x={quadrants[quadrant].x} y={quadrants[quadrant].y} width={quadrants[quadrant].w} height={quadrants[quadrant].h} fill="var(--text)" opacity={0.035} pointerEvents="none" />
          )}
          <g stroke="var(--border-strong)" pointerEvents="none">
            <line x1={cx0} x2={cx0} y1={top} y2={bottom} />
            <line x1={left} x2={right} y1={cy0} y2={cy0} />
          </g>
          <g pointerEvents="none" className="font-mono uppercase" fontSize={compact ? 8 : 10} fill="var(--text-subtle)">
            {quadrants.map((q, i) => (
              <text key={q.title} x={i % 2 ? right : left} y={i < 2 ? top + 10 : bottom - 4} textAnchor={i % 2 ? 'end' : 'start'}>{q.title}</text>
            ))}
          </g>
          <g pointerEvents="none" className="font-mono" fontSize={compact ? 9 : 11} fill="var(--text-muted)" stroke="var(--surface-1)" strokeWidth={4} style={{ paintOrder: 'stroke' }}>
            <text x={left} y={cy0 - 7}>← menos balón</text>
            <text x={right} y={cy0 - 7} textAnchor="end">{compact ? 'más dominio →' : 'más balón y dominio →'}</text>
            <text x={width / 2} y={18} textAnchor="middle">↑ más centros y juego aéreo</text>
            <text x={width / 2} y={height - 12} textAnchor="middle">↓ más pase corto</text>
          </g>

          {focusTeam.length > 1 && (
            <g pointerEvents="none">
              <path d={focusTeam.map((t, i) => `${i ? 'L' : 'M'}${x(t.pc1)},${y(t.pc2)}`).join('')} fill="none" stroke="var(--accent)" strokeWidth={1.5} strokeDasharray="4 4" />
              {focusTeam.map((t) => (
                <g key={isCurrent(t) ? 'now' : t.season}>
                  <circle cx={x(t.pc1)} cy={y(t.pc2)} r={4} fill="var(--accent)" stroke="var(--surface-1)" strokeWidth={1.5} />
                  <text x={x(t.pc1) + 8} y={y(t.pc2) - 9} fontSize={10} fill="var(--text)" stroke="var(--surface-1)" strokeWidth={4} style={{ paintOrder: 'stroke' }} className="num">
                    {isCurrent(t) ? 'ahora' : seasonLabel(t.season)}
                  </text>
                </g>
              ))}
            </g>
          )}
          {trail && hover && (
            <g pointerEvents="none">
              <line x1={x(trail.pc1)} y1={y(trail.pc2)} x2={x(hover.pc1)} y2={y(hover.pc2)} stroke="var(--text-muted)" strokeWidth={1.5} strokeDasharray="4 4" />
              <circle cx={x(trail.pc1)} cy={y(trail.pc2)} r={4} fill="var(--surface-1)" stroke="var(--text-muted)" strokeWidth={1.5} />
              <text x={x(trail.pc1) + 8} y={y(trail.pc2) + 4} fontSize={10} fill="var(--text-muted)" stroke="var(--surface-1)" strokeWidth={4} style={{ paintOrder: 'stroke' }} className="num">
                {seasonLabel(trail.season)}
              </text>
            </g>
          )}

          {ordered.map((t) => {
            const key = teamKey(t)
            const active = isHighlighted(t)
            const crestVisible = !all || active
            return (
              <g
                key={key}
                transform={`translate(${x(t.pc1)}, ${y(t.pc2)})`}
                opacity={t === hover ? 0 : active ? 1 : highlight || focus ? 0.25 : all ? 0.6 : 1}
                role="button"
                tabIndex={0}
                aria-label={tn(t.team)}
                aria-pressed={key === focus}
                onMouseEnter={() => setHovered(t)}
                onMouseLeave={() => setHovered(null)}
                onFocus={() => setHovered(t)}
                onBlur={() => setHovered(null)}
                onClick={(e) => {
                  e.stopPropagation()
                  onFocus(focus === key ? null : key)
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    onFocus(focus === key ? null : key)
                  }
                }}
                className="cursor-pointer"
              >
                <circle r={crestVisible ? badge / 2 + 2 : 8} fill="transparent" />
                {marker(t, crestVisible, active)}
              </g>
            )
          })}
          <MapLabels groups={groups} width={width} top={top + 25} bottom={bottom - 23} />
          {hover && (
            <g transform={`translate(${x(hover.pc1)}, ${y(hover.pc2)})`} pointerEvents="none">
              {marker(hover, true, isHighlighted(hover))}
            </g>
          )}
        </svg>
      )}
      {hover && (
        <div
          className="pointer-events-none absolute z-10 w-64 max-w-full border border-line-strong bg-surface-2 p-3"
          style={{ left: Math.max(0, Math.min(x(hover.pc1) + 20, width - 264)), top: Math.min(Math.max(y(hover.pc2) - 40, 8), height - 195) }}
        >
          <div className="flex flex-wrap items-baseline justify-between gap-x-2">
            <span className="text-label font-semibold">{tn(hover.team)}</span>
            <span className="text-micro text-subtle">{LEAGUES[hover.league].short} · {isCurrent(hover) ? `últimos ${hover.matches}` : seasonLabel(hover.season)}</span>
          </div>
          <div className="mt-1 text-caption font-medium text-muted">{archetypeOf(styles, hover.archetype).name}</div>
          {isCurrent(hover) && (
            <div className="mt-0.5 text-micro text-subtle">
              {hover.this_season} de {hover.matches} partidos de esta temporada{hover.short_sample ? ' · muestra corta' : ''}
            </div>
          )}
          <div className="mt-2.5 space-y-1">
            {topTraits(styles, hover).map((t) => (
              <div key={t.key} className="flex items-center gap-2 text-caption">
                <span className="w-28 truncate text-muted">{t.label}</span>
                <span className="relative h-1.5 flex-1">
                  <span className="absolute inset-y-0 left-1/2 w-px bg-line-strong" />
                  <span className="seg absolute inset-y-0 bg-muted" style={{ [t.z >= 0 ? 'left' : 'right']: '50%', width: `${Math.min(Math.abs(t.z), 2.5) / 2.5 * 50}%` }} />
                </span>
              </div>
            ))}
          </div>
          <div className="mt-2.5 border-t border-line pt-2 text-micro text-subtle">
            Se parece a {hover.similar.map((s) => tn(s.team)).join(', ')}
          </div>
        </div>
      )}
    </div>
  )
}

/** Los 5 rasgos en que más se aleja de la media (en desviaciones típicas). */
export function topTraits(s: Styles, t: StyleTeam) {
  return s.features
    .map((f) => ({ key: f.key, label: f.label, z: t.z[f.key] }))
    .sort((a, b) => Math.abs(b.z) - Math.abs(a.z))
    .slice(0, 5)
}

/* ---------------------------------------------------------------- minimapa (cambios de estilo) */

export function MiniMove({ styles, move }: { styles: Styles; move: Styles['movers'][number] }) {
  const ext = useExtent(styles)
  const W = 220
  const H = 140
  const x = scaleLinear().domain(ext.x).range([10, W - 10])
  const y = scaleLinear().domain(ext.y).range([H - 10, 10])
  const [a, b] = move.path
  const ink = 'var(--text-muted)'
  const id = `arrow-${move.team}-${move.from}`.replace(/\W/g, '')
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="block w-full">
      <defs>
        <marker id={id} viewBox="0 0 10 10" refX={8} refY={5} markerWidth={7} markerHeight={7} orient="auto-start-reverse">
          <path d="M0,0 L10,5 L0,10 z" fill={ink} />
        </marker>
      </defs>
      {styles.teams.filter((t) => t.season === move.to).map((t, i) => (
        <circle key={i} cx={x(t.pc1)} cy={y(t.pc2)} r={1.6} fill="var(--border-strong)" />
      ))}
      <line x1={x(0)} x2={x(0)} y1={0} y2={H} stroke="var(--border)" strokeDasharray="2 4" />
      <line x1={0} x2={W} y1={y(0)} y2={y(0)} stroke="var(--border)" strokeDasharray="2 4" />
      <line
        x1={x(a[0])}
        y1={y(a[1])}
        x2={x(b[0])}
        y2={y(b[1])}
        stroke={ink}
        strokeWidth={2}
        markerEnd={`url(#${id})`}
      />
      <circle cx={x(a[0])} cy={y(a[1])} r={4} fill={ink} stroke="var(--surface-1)" strokeWidth={1.5} />
    </svg>
  )
}

/* ---------------------------------------------------------------- huella del arquetipo */

export function Fingerprint({ styles, values, color, keys }: { styles: Styles; values: Record<string, number>; color: string; keys?: string[] }) {
  const feats = (keys ?? ['posesion', 'directo', 'xg', 'xg_contra', 'ppda', 'duelos_aereos', 'balon_parado', 'tiros_lejanos'])
    .map((k) => styles.features.find((f) => f.key === k)!)
  return (
    <div className="space-y-1.5">
      {feats.map((f) => {
        const z = values[f.key]
        return (
          <div key={f.key} className="grid grid-cols-[110px_minmax(0,1fr)] items-center gap-3 text-caption">
            <span className="truncate text-muted">{f.label}</span>
            <span className="relative h-2 rounded-full bg-surface-3">
              <span className="absolute -inset-y-0.5 left-1/2 w-px bg-line-strong" />
              <span
                className="seg absolute inset-y-0"
                style={{ background: color, [z >= 0 ? 'left' : 'right']: '50%', width: `${(Math.min(Math.abs(z), 2) / 2) * 50}%` }}
              />
            </span>
          </div>
        )
      })}
    </div>
  )
}

/* ---------------------------------------------------------------- estilo de un equipo */

export function TeamStyleCard({ styles, league, team, season }: { styles: Styles; league: string; team: string; season: number }) {
  const row = styles.teams.find((t) => t.league === league && t.team === team && t.season === season)
    ?? styles.teams.filter((t) => t.league === league && t.team === team).sort((a, b) => b.season - a.season)[0]
  const now = styles.current.find((t) => t.league === league && t.team === team)
  const useNow = !!now && season >= now.season
  if (!row && !now) return null
  const shown = (useNow ? now : row)!
  const a = archetypeOf(styles, shown.archetype)
  const history = styles.teams.filter((t) => t.league === league && t.team === team).sort((x, y) => x.season - y.season)
  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-[360px_minmax(0,1fr)]">
      <div className="relative overflow-hidden rounded-panel bg-surface-1 p-5">
        <div className="absolute inset-x-0 top-0 h-1" style={{ background: a.color }} />
        <div className="relative">
          <div className="text-caption text-subtle">
            {useNow ? `Ahora · últimos ${now!.matches} partidos (${now!.this_season} de esta temporada)` : `Arquetipo · ${seasonLabel(shown.season)}`}
          </div>
          <div className="mt-1 text-[22px] font-semibold tracking-[-0.02em]" style={{ color: a.color }}>{a.name}</div>
          <p className="mt-2 text-label leading-5 text-muted">{a.description}</p>
          <div className="mt-5 text-caption text-subtle">En qué se sale de la media</div>
          <div className="mt-2">
            <Fingerprint styles={styles} values={shown.z} color={a.color} keys={topTraits(styles, shown).map((t) => t.key)} />
          </div>
          <div className="mt-5 text-caption text-subtle">{useNow ? 'Se parece a (temporada pasada)' : 'Los más parecidos esta temporada'}</div>
          <ul className="mt-2 space-y-1.5">
            {shown.similar.map((s) => (
              <li key={s.team} className="text-label">
                <a href={`/equipos/${s.league}/${encodeURIComponent(s.team)}?tab=estilo`} className="text-fg hover:underline">{tn(s.team)}</a>
                <span className="ml-1.5 text-micro text-subtle">{LEAGUES[s.league].short}</span>
              </li>
            ))}
          </ul>
          {(history.length > 1 || now) && (
            <>
              <div className="mt-5 text-caption text-subtle">Temporada a temporada</div>
              <ol className="mt-2 space-y-1">
                {history.map((h) => (
                  <li key={h.season} className="flex items-center gap-2 text-caption">
                    <span className="num w-12 text-subtle">{seasonLabel(h.season)}</span>
                    <span className="size-2 rounded-full" style={{ background: archetypeOf(styles, h.archetype).color }} />
                    <span className="text-muted">{archetypeOf(styles, h.archetype).name}</span>
                  </li>
                ))}
                {now && (
                  <li className="flex items-center gap-2 text-caption">
                    <span className="w-12 text-subtle">ahora</span>
                    <span className="size-2 rounded-full" style={{ background: archetypeOf(styles, now.archetype).color }} />
                    <span className="font-medium text-fg">{archetypeOf(styles, now.archetype).name}</span>
                  </li>
                )}
              </ol>
            </>
          )}
        </div>
      </div>
      <div className="overflow-hidden rounded-panel bg-surface-1">
        <StyleMap styles={styles} season={useNow ? 'now' : shown.season} league={league} focus={`${league}|${team}`} onFocus={() => {}} height={520} />
      </div>
    </div>
  )
}
