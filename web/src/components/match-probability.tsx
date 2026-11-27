import { teamName, type MatchDetail } from "../lib/api"
import { num, pct } from "../lib/format"
import { Panel, PanelHeader, Stat } from "./ui"

export function MatchProbability({ d }: { d: MatchDetail }) {
  const { scorelines, match } = d
  if (!scorelines) return null
  const peak = Math.max(0.01, ...scorelines.matrix.flat())
  return (
        <Panel>
          <PanelHeader title="Marcadores probables" />
          <div className="max-w-xl px-4 pb-4">
            <div className="mb-2 text-center text-caption text-muted">Goles {teamName(match.away)}</div>
            <div className="flex items-center gap-1.5">
              <div className="rotate-180 text-center text-caption text-muted [writing-mode:vertical-rl]">Goles {teamName(match.home)}</div>
              <table aria-label="Probabilidades por marcador" className="num w-full table-fixed border-separate border-spacing-0.5 text-center text-caption">
                <thead>
                  <tr><td className="w-5" />{Array.from({ length: 6 }, (_, i) => <th key={i} scope="col" className="font-normal text-muted">{i}</th>)}</tr>
                </thead>
                <tbody>
                  {scorelines.matrix.map((row, h) => (
                    <tr key={h}>
                      <th scope="row" className="font-normal text-muted">{h}</th>
                      {row.map((p, a) => {
                        const actual = h === match.home_goals && a === match.away_goals
                        return <td key={a} title={`${h}–${a} · ${pct(p, 2)}${actual ? ' · Resultado real' : ''}`} className="h-9 rounded-[3px]" style={{ backgroundColor: `color-mix(in srgb, var(--accent) ${5 + p / peak * 29}%, var(--surface-1))`, boxShadow: actual ? 'inset 0 0 0 2px var(--text)' : undefined }} aria-label={`${pct(p, 2)}${actual ? ', resultado real' : ''}`}>{p >= 0.01 && pct(p)}</td>
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3 border-t border-line px-4 py-3 sm:grid-cols-4">
            <Stat label="λ local" value={num(scorelines.lam_home)} />
            <Stat label="λ visitante" value={num(scorelines.lam_away)} />
            <Stat label="Más de 2,5 goles" value={pct(scorelines.over25, 1)} />
            <Stat label="Ambos marcan" value={pct(scorelines.btts, 1)} />
          </div>
        </Panel>
  )
}
