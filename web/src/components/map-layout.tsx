import { type ReactNode } from 'react'
import { cx } from './ui'

export function MapFilters({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-wrap items-start gap-2 [&_[role=radiogroup]]:h-auto [&_[role=radiogroup]]:max-w-full [&_[role=radiogroup]]:flex-wrap [&_[role=radio]]:h-7 [&_[role=radio]]:px-2">
      {children}
    </div>
  )
}

export function MapGroupGrid({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-1 gap-2 lg:grid-cols-3">{children}</div>
}

export function MapGroupCard({ name, count, active, onSelect, children }: {
  name: string; count: number; active: boolean; onSelect: () => void; children: ReactNode
}) {
  return (
    <article className={cx('relative min-w-0 border border-line border-t-2 bg-surface-1 hover:bg-surface-2', active && 'border-t-accent')}>
      <h3>
        <button type="button" aria-pressed={active} onClick={onSelect} className={cx('flex min-h-9 w-full items-baseline justify-between gap-2 px-3 py-2 text-left font-mono text-[13px] after:absolute after:inset-0 after:content-[""]', active && 'bg-surface-2 text-accent')}>
          <span>{name}</span>
          <span className="num shrink-0 text-caption text-muted">{count}</span>
        </button>
      </h3>
      <div className="px-3 pb-3">{children}</div>
    </article>
  )
}

export function MapLabels({ groups, width, top, bottom }: {
  groups: { id: string; name: string; x: number; y: number }[]; width: number; top: number; bottom: number
}) {
  const fontSize = width < 480 ? 9 : 11
  const gap = fontSize + 7
  const labels = groups.slice().sort((a, b) => a.y - b.y).map((group, i, sorted) => {
    const inset = group.name.length * fontSize * 0.36 + 5
    return {
      ...group,
      lx: Math.max(inset, Math.min(width - inset, group.x)),
      ly: Math.max(top, Math.min(bottom - (sorted.length - i - 1) * gap, group.y)),
    }
  })
  labels.forEach((label, i) => {
    if (i > 0) label.ly = Math.max(label.ly, labels[i - 1].ly + gap)
  })

  return (
    <g pointerEvents="none" className="font-mono uppercase" fontSize={fontSize}>
      {labels.map(({ id, name, x, y, lx, ly }) => (
        <g key={id}>
          {Math.abs(ly - y) > 10 && <line x1={x} y1={y} x2={lx} y2={ly} stroke="var(--text-subtle)" opacity={0.45} />}
          <text x={lx} y={ly} textAnchor="middle" dominantBaseline="central" fill="var(--text-muted)" stroke="var(--surface-1)" strokeWidth={4} strokeLinejoin="round" style={{ paintOrder: 'stroke' }}>{name}</text>
        </g>
      ))}
    </g>
  )
}
