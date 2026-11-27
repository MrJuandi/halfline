import { useSearchParams } from "react-router-dom"
import { ModelMethod } from "../components/model-method"
import { motion } from 'motion/react'
import { Calibration, Legend } from '../components/charts'
import { PageHeader, useCrumbs } from '../components/shell'
import { cx, ErrorState, Panel, PanelHeader, Skeleton, Stat, Tabs } from '../components/ui'
import { api, useApiWithFixture, type ModelEval } from '../lib/api'
import { int, LEAGUES, num, pct, seasonLabel, signed } from '../lib/format'

const ease = [0.16, 1, 0.3, 1] as const

const METRICS = [
  { k: 'logloss', label: 'Log-loss', hint: 'Penaliza la confianza equivocada.' },
  { k: 'brier', label: 'Brier', hint: 'Error cuadrático de las tres probabilidades.' },
  { k: 'rps', label: 'RPS', hint: 'Tiene en cuenta el orden local · empate · visitante.' },
] as const

const isMarket = (name: string) => name.startsWith('Mercado')

/** Todos los modelos sobre una misma pista de log-loss: cuanto más a la izquierda, mejor. */
function Ranking({ e }: { e: ModelEval }) {
  // Las frecuencias quedan tan lejos que aplastarían la escala: ya salen en el veredicto
  const rows = [...e.ranking].filter((r) => r.model !== 'Frecuencias').sort((a, b) => a.logloss - b.logloss)
  if (!rows.length) return <div className="px-5 pb-5 text-label text-muted">Sin modelos evaluados</div>
  const lo = Math.min(...rows.map((r) => r.logloss + (isMarket(r.model) ? 0 : Math.min(0, r.ci[0] - r.vs_market)))) - 0.005
  const hi = Math.max(...rows.map((r) => r.logloss + (isMarket(r.model) ? 0 : Math.max(0, r.ci[1] - r.vs_market)))) + 0.005
  const x = (v: number) => ((v - lo) / (hi - lo)) * 100
  return (
    <ul className="space-y-1 px-5 pb-5">
      {rows.map((r, i) => {
        const shown = r.model === e.model
        const market = isMarket(r.model)
        return (
          <li key={r.model} className={cx('grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_48px] items-center gap-2 sm:grid-cols-[minmax(0,190px)_minmax(0,1fr)_56px] sm:gap-4 rounded-[8px] px-2 py-1.5', shown && 'bg-surface-2')}>
            <span title={r.model} className={cx('truncate text-label', market || shown ? 'font-medium text-fg' : 'text-muted')}>
              {r.model}
            </span>
            <span className="relative h-5">
              <span className="absolute inset-x-0 top-1/2 h-[2px] -translate-y-1/2 rounded-full bg-surface-3" />
              {!market && r.ci[1] > r.ci[0] && (
                <span
                  className="absolute top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-line-strong"
                  style={{ left: `${x(r.logloss - (r.vs_market - r.ci[0]))}%`, width: `${x(r.logloss + (r.ci[1] - r.vs_market)) - x(r.logloss - (r.vs_market - r.ci[0]))}%` }}
                  title="Intervalo de confianza del 95 % de la diferencia con el mercado"
                />
              )}
              <motion.span
                className="absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full"
                style={{ background: market ? "var(--surface-1)" : shown ? "var(--accent)" : "var(--text-subtle)", border: market ? "1.5px dashed var(--text-muted)" : undefined }}
                initial={{ left: '100%', opacity: 0 }}
                animate={{ left: `${x(r.logloss)}%`, opacity: 1 }}
                transition={{ duration: 0.8, delay: 0.15 + i * 0.04, ease }}
              />
            </span>
            <span className="num text-right text-label text-muted">{num(r.logloss, 3)}</span>
          </li>
        )
      })}
      <li className="px-2 pt-2 text-right text-caption text-muted">Log-loss ↓</li>
    </ul>
  )
}

function Bets({ e }: { e: ModelEval }) {
  const rows = [...e.bets].sort((a, b) => b.roi - a.roi)
  const lo = Math.min(-0.3, ...rows.map((r) => r.roi_ci[0]))
  const hi = Math.max(0.05, ...rows.map((r) => r.roi_ci[1]))
  const x = (v: number) => ((v - lo) / (hi - lo)) * 100
  return (
    <Panel>
      <PanelHeader title="Apuestas simuladas" sub="Retorno por euro · IC 95 %" />
      <ul className="space-y-3 px-5 pb-5">
        {rows.map((r) => (
          <li key={r.model} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_64px] items-center gap-4 text-label">
            <span className="min-w-0">
              <span className="block truncate">{r.model}</span>
              <span className="num block text-caption text-muted">{int(r.bets)} apuestas</span>
            </span>
            <span className="relative h-6">
              <span className="absolute inset-y-0 w-px bg-line-strong" style={{ left: `${x(0)}%` }} />
              <span className="absolute top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-neg/35" style={{ left: `${x(r.roi_ci[0])}%`, width: `${x(r.roi_ci[1]) - x(r.roi_ci[0])}%` }} />
              <span className="absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-neg" style={{ left: `${x(r.roi)}%` }} />
            </span>
            <span className="num text-right font-semibold text-neg">{pct(r.roi, 1)}</span>
          </li>
        ))}
      </ul>
    </Panel>
  )
}

function Precision() {
  const { data: e, error, loading } = useApiWithFixture<ModelEval>(api.model)
  if (error) return <ErrorState message="No se pudo cargar la evaluación del modelo." />
  if (loading) return <div className="space-y-6"><Skeleton className="h-24" /><Skeleton className="h-64" /><div className="grid gap-6 xl:grid-cols-2"><Skeleton className="h-96" /><Skeleton className="h-96" /></div></div>
  const total = e?.leagues.find((l) => l.league === null)
  if (!e || !total) return <Panel className="p-6 text-label text-muted">Evaluación no disponible</Panel>
  const gap = total.model.logloss - total.market.logloss
  const interval = e.ranking.find((r) => r.model === e.model)?.ci
  const frequencies = e.ranking.find((r) => r.model === "Frecuencias")
  return (
    <div className="space-y-6">
      <div>
        <h2 className="mb-1 text-label font-semibold">Log-loss</h2>
        <div className="grid grid-cols-3 gap-3">
        <Stat label="Modelo" value={num(total.model.logloss, 3)} sub={e.model} tone="accent" />
        <Stat label="Mercado" value={num(total.market.logloss, 3)} sub={e.market} />
        <Stat label="Diferencia" value={signed(gap, 3)} sub={interval && `IC 95 % [${signed(interval[0], 3)}, ${signed(interval[1], 3)}]`} />
        </div>
      </div>
      <Panel>
        <PanelHeader title="Métricas de prueba" sub={`${int(total.n)} partidos · ${e.seasons.map(seasonLabel).join(", ")}`} />
        <table className="w-full text-label">
          <thead className="border-y border-line text-caption text-muted">
            <tr><th scope="col" className="px-4 py-2 text-left font-normal">Métrica ↓</th><th scope="col" className="px-4 py-2 text-right font-normal">Modelo</th><th scope="col" className="px-4 py-2 text-right font-normal">Mercado</th></tr>
          </thead>
          <tbody className="divide-y divide-line">
            {METRICS.map((m) => {
              const a = total.model[m.k]
              const b = total.market[m.k]
              return (
                <tr key={m.k}>
                  <th scope="row" className="px-4 py-2 text-left font-medium" title={m.hint}>{m.label}</th>
                  <td className={cx("num px-4 py-2 text-right", a < b && "font-semibold")}>{num(a, 3)}</td>
                  <td className={cx("num px-4 py-2 text-right", b < a && "font-semibold")}>{num(b, 3)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </Panel>

      <Panel>
        <PanelHeader title="Ranking de modelos" sub="Log-loss · IC 95 % vs. mercado" />
        <Ranking e={e} />
        {frequencies && (
          <div className="flex justify-between border-t border-line px-5 py-2 text-label text-muted">
            <span>Frecuencias</span><span className="num">{num(frequencies.logloss, 3)}</span>
          </div>
        )}
      </Panel>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Panel>
          <PanelHeader
            title="Calibración"
            aside={<Legend items={[{ label: e.model, color: 'var(--accent)' }, { label: 'Mercado', color: 'var(--text-muted)', dashed: true }]} />}
          />
          <div className="px-5 pb-5">
            {e.calibration.model.length || e.calibration.market.length ? <Calibration model={e.calibration.model} market={e.calibration.market} height={360} /> : <div className="text-label text-muted">Sin datos de calibración</div>}
          </div>
        </Panel>
        <Panel className="min-w-0">
          <PanelHeader title="Por liga" sub="Log-loss" />
          <div className="overflow-x-auto" role="region" aria-label="Precisión por liga" tabIndex={0}>
          <table className="w-full min-w-[510px] text-label">
            <thead className="border-y border-line text-caption text-muted">
              <tr>
                <th className="px-5 py-2.5 text-left font-normal">Liga</th>
                <th className="px-2 py-2.5 text-right font-normal">Partidos</th>
                <th className="px-2 py-2.5 text-right font-normal">Modelo</th>
                <th className="px-2 py-2.5 text-right font-normal">Mercado</th>
                <th className="px-5 py-2.5 text-left font-normal">Diferencia</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {e.leagues.map((r) => {
                const d = r.model.logloss - r.market.logloss
                const all = r.league === null
                return (
                  <tr key={r.league ?? 'all'} className={cx('h-12', all && 'bg-surface-2/60')}>
                    <td className={cx('px-5', all && 'font-semibold')}>{all ? 'Todas' : LEAGUES[r.league!].name}</td>
                    <td className="num px-2 text-right text-muted">{int(r.n)}</td>
                    <td className={cx('num px-2 text-right', d < 0 ? 'font-semibold' : 'text-muted')}>{num(r.model.logloss, 3)}</td>
                    <td className={cx('num px-2 text-right', d >= 0 ? 'font-semibold' : 'text-muted')}>{num(r.market.logloss, 3)}</td>
                    <td className="px-5">
                      <div className="flex items-center gap-2">
                        <div className="h-1.5 w-28 overflow-hidden rounded-full bg-surface-3">
                          <motion.div className="h-full rounded-full bg-neg/80" initial={{ width: 0 }} animate={{ width: `${Math.min(1, Math.abs(d) / 0.03) * 100}%` }} transition={{ duration: 0.7, ease }} />
                        </div>
                        <span className="num text-caption text-muted">{d >= 0 ? '+' : '−'}{num(Math.abs(d), 3)}</span>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          </div>
        </Panel>
      </div>
      {e.bets.length > 0 && <Bets e={e} />}
    </div>
  )
}

const TABS = [
  { value: "como-funciona", label: "Cómo funciona" },
  { value: "precision", label: "Precisión" },
]

export default function Model() {
  useCrumbs([{ label: "Modelo" }])
  const [params, setParams] = useSearchParams()
  const tab = params.get("tab") === "precision" ? "precision" : "como-funciona"
  return (
    <>
      <PageHeader title="Modelo" />
      <div className="mb-6">
        <Tabs id="model" panelId="model-panel" tabs={TABS} value={tab} onChange={(value) => setParams((previous) => {
          const next = new URLSearchParams(previous)
          next.set("tab", value)
          return next
        })} />
      </div>
      <div id="model-panel" role="tabpanel" aria-labelledby={`model-tab-${tab}`}>
        {tab === "precision" ? <Precision /> : <ModelMethod />}
      </div>
    </>
  )
}
