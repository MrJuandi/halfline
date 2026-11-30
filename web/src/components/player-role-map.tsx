import { extent } from 'd3-array'
import { scaleLinear } from 'd3-scale'
import { memo, useCallback, useMemo, useState } from 'react'
import type { PlayerDot, PlayerRole } from '../lib/api'
import { teamName } from '../lib/api'
import { num } from '../lib/format'

export type RoleGroup = PlayerRole & { players: PlayerDot[] }
type Project = (value: number) => number

const dotKey = (p: PlayerDot) => p.player_id + p.team
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))

function layoutBubbles(groups: RoleGroup[], x: Project, y: Project, width: number, height: number) {
  const largest = Math.max(1, ...groups.map(({ players }) => players.length))
  const maxRadius = Math.min(width * 0.11, height * 0.118, 64)
  const bubbles = groups.filter(({ players }) => players.length > 0).map((group) => {
    const [cx, cy] = [x(group.pc[0]), y(group.pc[1])]
    return { group, cx, cy, x: cx, y: cy, r: maxRadius * Math.sqrt(group.players.length / largest) }
  })

  // Pull toward the centroid first, then let the bubbles settle without attraction.
  for (let step = 0; step < 100; step++) {
    if (step < 65) {
      for (const bubble of bubbles) {
        bubble.x += (bubble.cx - bubble.x) * 0.08
        bubble.y += (bubble.cy - bubble.y) * 0.08
      }
    }
    for (const [i, a] of bubbles.entries()) {
      for (const b of bubbles.slice(i + 1)) {
        const dx = b.x - a.x || 0.001
        const dy = b.y - a.y
        const distance = Math.hypot(dx, dy)
        const overlap = a.r + b.r + 8 - distance
        if (overlap <= 0) continue
        const pushX = dx * overlap / distance / 2
        const pushY = dy * overlap / distance / 2
        a.x -= pushX
        a.y -= pushY
        b.x += pushX
        b.y += pushY
      }
    }
    for (const bubble of bubbles) {
      bubble.x = clamp(bubble.x, bubble.r + 5, width - bubble.r - 5)
      bubble.y = clamp(bubble.y, bubble.r + 28, height - bubble.r - 28)
    }
  }
  return bubbles
}

function labelLines(name: string, maxChars: number) {
  const lines: string[] = []
  for (const word of name.split(' ')) {
    const last = lines.at(-1)
    if (last && (last + ' ' + word).length <= maxChars) lines[lines.length - 1] = last + ' ' + word
    else lines.push(word)
  }
  return lines
}

const PlayerTexture = memo(function PlayerTexture({ players, x, y }: { players: PlayerDot[]; x: Project; y: Project }) {
  return (
    <g fill="var(--text-subtle)" fillOpacity={0.18} pointerEvents="none" aria-hidden="true">
      {players.map((p) => <circle key={dotKey(p)} cx={x(p.pc1)} cy={y(p.pc2)} r={1.5} />)}
    </g>
  )
})

export function PlayerRoleMap({
  players, groups, role, selected, hoveredRole, onHoverRole, onRole, onPlayer,
}: {
  players: PlayerDot[]
  groups: RoleGroup[]
  role: RoleGroup | undefined
  selected: PlayerDot | undefined
  hoveredRole: string | null
  onHoverRole: (key: string | null) => void
  onRole: (key: string) => void
  onPlayer: (player: PlayerDot) => void
}) {
  const [{ width, height }, setSize] = useState({ width: 0, height: 0 })
  const [hoveredPlayer, setHoveredPlayer] = useState<PlayerDot | null>(null)
  const ref = useCallback((element: HTMLDivElement | null) => {
    if (!element) return
    const measure = () => setSize({ width: element.clientWidth, height: element.clientHeight })
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  const { x, y } = useMemo(() => {
    const domain = (axis: 'pc1' | 'pc2', i: 0 | 1) => {
      const values = [...players.map((p) => p[axis]), ...groups.map((g) => g.pc[i]), 0]
      const [min = -1, max = 1] = extent(values)
      return [min - 0.3, max + 0.3]
    }
    return {
      x: scaleLinear().domain(domain('pc1', 0)).range([16, width - 16]),
      y: scaleLinear().domain(domain('pc2', 1)).range([height - 36, 36]),
    }
  }, [players, groups, width, height])
  const bubbles = useMemo(() => layoutBubbles(groups, x, y, width, height), [groups, x, y, width, height])
  const otherPlayers = useMemo(() => role ? players.filter((p) => p.role !== role.key) : players, [players, role])
  const tip = hoveredPlayer && hoveredPlayer !== selected && role?.players.includes(hoveredPlayer) ? hoveredPlayer : null
  const fontSize = width < 440 ? 9 : 11
  const charWidth = fontSize * 0.68
  const lineHeight = fontSize + 2
  const selectedX = selected ? x(selected.pc1) : 0
  const labelOnLeft = selectedX > width / 2
  const selectedLabelX = selectedX + (labelOnLeft ? -12 : 12)
  const selectedLabelWidth = (labelOnLeft ? selectedLabelX : width - selectedLabelX) - 12
  const selectedLabel = selected ? labelLines(selected.name, Math.floor(selectedLabelWidth / charWidth)) : []

  return (
    <div ref={ref} className="relative h-[360px] w-full md:h-[560px]">
      {width > 0 && (
        <svg width={width} height={height} className="block" aria-label="Mapa de jugadores por creación y cercanía al gol" onMouseLeave={() => setHoveredPlayer(null)}>
          <g stroke="var(--border)" strokeDasharray="3 5" pointerEvents="none" aria-hidden="true">
            <line x1={x(0)} x2={x(0)} y1={28} y2={height - 28} />
            <line x1={16} x2={width - 16} y1={y(0)} y2={y(0)} />
          </g>
          <g className="font-mono" fontSize={fontSize} fill="var(--text-muted)">
            <text x={16} y={19}>↑ más creación</text>
            <text x={width - 16} y={height - 12} textAnchor="end">más cerca del gol →</text>
          </g>
          <PlayerTexture players={otherPlayers} x={x} y={y} />
          {bubbles.filter(({ group }) => group !== role).map((bubble) => {
            const { group, r, cx, cy } = bubble
            const active = hoveredRole === group.key
            const labelWidth = r * 1.65
            const lines = labelLines(group.name, Math.floor(labelWidth / charWidth))
            return (
              <g
                key={group.key}
                role="button"
                tabIndex={0}
                aria-label={`${group.name}, ${num(group.players.length, 0)} jugadores`}
                className="group cursor-pointer outline-none"
                onMouseEnter={() => onHoverRole(group.key)}
                onMouseLeave={() => onHoverRole(null)}
                onFocus={() => onHoverRole(group.key)}
                onBlur={() => onHoverRole(null)}
                onClick={() => onRole(group.key)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault()
                    onRole(group.key)
                  }
                }}
              >
                {Math.hypot(bubble.x - cx, bubble.y - cy) > 3 && (
                  <line x1={cx} y1={cy} x2={bubble.x} y2={bubble.y} stroke="var(--border-strong)" opacity={role ? 0.4 : 1} pointerEvents="none" />
                )}
                <circle
                  cx={bubble.x}
                  cy={bubble.y}
                  r={r}
                  fill={role ? 'transparent' : 'var(--surface-3)'}
                  stroke={active ? 'var(--accent)' : 'var(--border-strong)'}
                  strokeOpacity={role && !active ? 0.5 : 1}
                  className="group-focus-visible:stroke-accent group-focus-visible:stroke-2"
                />
                {!role && (
                  <text x={bubble.x} y={bubble.y - lines.length * lineHeight / 2} textAnchor="middle" dominantBaseline="central" fontSize={fontSize} className="pointer-events-none font-mono" fill="var(--text)" aria-hidden="true">
                    {lines.map((line, i) => (
                      <tspan key={i} x={bubble.x} dy={i === 0 ? 0 : lineHeight} textLength={line.length * charWidth > labelWidth ? labelWidth : undefined} lengthAdjust="spacingAndGlyphs">{line}</tspan>
                    ))}
                    <tspan x={bubble.x} dy={lineHeight + 2} fill="var(--text-muted)">{num(group.players.length, 0)}</tspan>
                  </text>
                )}
              </g>
            )
          })}
          {role?.players.map((p) => (
            <g
              key={dotKey(p)}
              className="cursor-pointer"
              onMouseEnter={() => setHoveredPlayer(p)}
              onMouseLeave={() => setHoveredPlayer(null)}
              onClick={() => {
                setHoveredPlayer(null)
                onPlayer(p)
              }}
              aria-hidden="true"
            >
              <circle cx={x(p.pc1)} cy={y(p.pc2)} r={6} fill="transparent" />
              <circle cx={x(p.pc1)} cy={y(p.pc2)} r={3.5} fill="var(--accent)" />
            </g>
          ))}
          {selected && (
            <g pointerEvents="none">
              <circle cx={selectedX} cy={y(selected.pc2)} r={3.5} fill="var(--accent)" />
              <circle cx={selectedX} cy={y(selected.pc2)} r={8} fill="none" stroke="var(--accent)" strokeWidth={1.5} />
              <text x={selectedLabelX} y={y(selected.pc2) - (selectedLabel.length - 1) * lineHeight / 2} textAnchor={labelOnLeft ? 'end' : 'start'} dominantBaseline="central" className="font-mono" fontSize={fontSize} fill="var(--text)" stroke="var(--surface-1)" strokeWidth={4} style={{ paintOrder: 'stroke' }}>
                {selectedLabel.map((line, i) => (
                  <tspan key={i} x={selectedLabelX} dy={i === 0 ? 0 : lineHeight} textLength={line.length * charWidth > selectedLabelWidth ? selectedLabelWidth : undefined} lengthAdjust="spacingAndGlyphs">{line}</tspan>
                ))}
              </text>
            </g>
          )}
        </svg>
      )}
      {tip && (
        <div role="tooltip" className="pointer-events-none absolute z-10 max-w-52 border border-line-strong bg-surface-2 px-3 py-2 text-caption" style={{ left: clamp(x(tip.pc1) + 12, 4, width - 212), top: clamp(y(tip.pc2) - 54, 4, height - 64) }}>
          <div className="font-medium text-fg">{tip.name}</div>
          <div className="text-muted">{teamName(tip.team)} · {num(tip.minutes, 0)} min</div>
        </div>
      )}
    </div>
  )
}
