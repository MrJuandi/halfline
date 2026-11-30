import { ArrowLeft, ChevronRight, Search } from 'lucide-react'
import { motion } from 'motion/react'
import { useMemo, useRef, useState, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { PlayerRoleMap, type RoleGroup } from '../components/player-role-map'
import { useCrumbs } from '../components/shell'
import { PlayerPhoto } from '../components/team'
import { cx, ErrorState, Panel, PanelHeader, Select, Skeleton, TeamBadge } from '../components/ui'
import { playerUrl, playersUrl, useApi, type PlayerDot, type PlayerMap, type PlayerProfile, type PlayerRole, teamName as tn } from '../lib/api'
import { LEAGUE_ORDER, LEAGUES, num, seasonLabel } from '../lib/format'

const ease = [0.16, 1, 0.3, 1] as const
const playerCount = new Intl.NumberFormat('es-ES', { useGrouping: 'always' })
const normalize = (value: string) => value.trim().toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '')

function PlayerSearch({ players, onSelect }: { players: PlayerDot[]; onSelect: (player: PlayerDot) => void }) {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const q = normalize(query)
  const matches = q.length >= 2 ? players.filter((p) => normalize(p.name).includes(q)).slice(0, 6) : []
  const select = (player: PlayerDot) => {
    onSelect(player)
    setQuery('')
    setOpen(false)
    input.current?.focus()
  }

  return (
    <form
      role="search"
      className="relative min-w-0 flex-1 lg:w-54 lg:flex-none"
      onFocus={() => setOpen(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false)
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && open) {
          input.current?.focus()
          setOpen(false)
        }
        if (event.key === 'Enter' && event.target === input.current && open && matches[0] && !event.nativeEvent.isComposing) {
          event.preventDefault()
          select(matches[0])
        }
      }}
      onSubmit={(event) => event.preventDefault()}
    >
      <label className="flex h-9 w-full items-center gap-2 border border-line bg-surface-1 px-2.5 text-label focus-within:border-accent">
        <Search size={15} className="shrink-0 text-subtle" aria-hidden="true" />
        <input
          ref={input}
          type="search"
          aria-label="Buscar jugador"
          autoComplete="off"
          value={query}
          onChange={(event) => { setQuery(event.target.value); setOpen(true) }}
          placeholder="Buscar jugador"
          className="w-full min-w-0 bg-transparent outline-none placeholder:text-subtle"
        />
      </label>
      {open && q.length >= 2 && (
        <ul aria-label="Resultados de búsqueda" className="absolute right-0 z-20 mt-1 w-64 max-w-[calc(100vw-32px)] border border-line-strong bg-surface-2 p-1 float-shadow">
          {matches.length === 0 && <li className="px-2 py-1.5 text-caption text-muted" role="status">Sin coincidencias</li>}
          {matches.map((player) => (
            <li key={player.player_id + player.team}>
              <button type="button" onClick={() => select(player)} className="flex min-h-11 w-full items-center gap-2.5 px-2 py-1.5 text-left hover:bg-surface-3 focus-visible:bg-surface-3">
                <PlayerPhoto name={player.name} photo={player.photo} size={24} />
                <span className="min-w-0">
                  <span className="block text-label">{player.name}</span>
                  <span className="block text-caption text-subtle">{tn(player.team)}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </form>
  )
}

function BackButton({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="inline-flex min-h-11 items-center gap-2 px-4 font-mono text-caption text-muted hover:text-accent focus-visible:-outline-offset-2">
      <ArrowLeft size={14} aria-hidden="true" /> {children}
    </button>
  )
}

function RoleList({ groups, hovered, onHover, onSelect }: {
  groups: RoleGroup[]
  hovered: string | null
  onHover: (key: string | null) => void
  onSelect: (key: string) => void
}) {
  const largest = groups[0]?.players.length || 1
  return (
    <Panel className="min-w-0 lg:flex lg:min-h-[562px] lg:flex-col">
      <h2 className="border-b border-line px-4 py-3 text-h2">Roles</h2>
      <ul className="divide-y divide-line lg:grid lg:flex-1 lg:auto-rows-fr">
        {groups.map(({ key, name, players }) => {
          const active = hovered === key
          return (
            <li key={key} className="flex min-w-0">
              <button
                type="button"
                onClick={() => onSelect(key)}
                onMouseEnter={() => onHover(key)}
                onMouseLeave={() => onHover(null)}
                onFocus={() => onHover(key)}
                onBlur={() => onHover(null)}
                className={cx('grid min-h-11 w-full grid-cols-[minmax(0,1fr)_minmax(32px,0.45fr)_3ch] items-center gap-2 px-3 text-left font-mono text-[11px] focus-visible:-outline-offset-2 xl:gap-3 xl:px-4', active && 'bg-surface-2')}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <ChevronRight size={12} className={cx('shrink-0', active ? 'text-accent' : 'text-subtle')} aria-hidden="true" />
                  {name}
                </span>
                <span className="seg h-1.5 bg-surface-3" aria-hidden="true">
                  <span className={cx('block h-full', active ? 'bg-accent' : 'bg-subtle')} style={{ width: `${100 * players.length / largest}%` }} />
                </span>
                <span className={cx('text-right tabular-nums', active ? 'text-accent' : 'text-muted')}>{num(players.length, 0)}</span>
              </button>
            </li>
          )
        })}
      </ul>
    </Panel>
  )
}

function RoleDetail({ role, onBack, onSelect }: { role: RoleGroup; onBack: () => void; onSelect: (player: PlayerDot) => void }) {
  return (
    <Panel className="min-w-0">
      <BackButton onClick={onBack}>Todos los roles</BackButton>
      <div className="border-b border-line px-4 pb-3">
        <h2 className="text-[22px] leading-tight">{role.name}</h2>
        <div className="mt-1.5 text-caption text-muted">{role.description}</div>
        <ul aria-label="Rasgos destacados" className="mt-2.5 flex flex-wrap gap-1.5">
          {role.traits_high.map((trait) => <li key={trait} className="border border-line px-1.5 py-0.5 text-caption text-muted">{trait}</li>)}
        </ul>
      </div>
      {role.players.length === 0 ? (
        <div className="px-4 py-3 text-caption text-muted">Sin jugadores con estos filtros</div>
      ) : (
        <>
          <h3 className="px-4 pt-2.5 pb-1 text-caption text-muted">Más minutos</h3>
          <ol aria-label="Jugadores con más minutos" className="divide-y divide-line">
            {role.players.slice(0, 10).map((p) => (
              <li key={p.player_id + p.team}>
                <button type="button" onClick={() => onSelect(p)} className="flex min-h-10 w-full items-center gap-2.5 px-4 py-1 text-left hover:bg-surface-2 focus-visible:-outline-offset-2">
                  <TeamBadge team={p.team} size={22} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-label leading-tight">{p.name}</span>
                    <span className="block text-caption leading-tight text-muted">{tn(p.team)}</span>
                  </span>
                  <span className="shrink-0 font-mono text-caption text-subtle">{num(p.minutes, 0)}′</span>
                </button>
              </li>
            ))}
          </ol>
        </>
      )}
    </Panel>
  )
}

function Profile({ id, initialSeason, roles, onSelect }: { id: string; initialSeason?: number | 'now'; roles: Record<string, PlayerRole>; onSelect: (id: string) => void }) {
  const [which, setWhich] = useState(initialSeason)
  const { data: p, error } = useApi<PlayerProfile>(playerUrl(id, which))
  if (error) return <ErrorState message="Este jugador no tiene perfil." hint="Hacen falta al menos 900 minutos en una temporada." />
  if (!p) return <Skeleton className="h-[500px] w-full" />
  const role = roles[p.role]
  const feats = [...p.features].sort((a, b) => b.pct_role - a.pct_role)
  const seasons: (number | 'now')[] = [...new Set(p.seasons)]
  if (p.has_now) seasons.push('now')
  return (
    <motion.div key={id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3, ease }} className="flex flex-col gap-3">
      <Panel className="relative overflow-hidden">
        <div className="absolute inset-x-0 top-0 h-0.5 bg-accent" />
        <div className="relative flex items-center gap-4 px-5 py-5">
          <PlayerPhoto name={p.name} photo={p.photo} size={64} />
          <div className="min-w-0">
            <div className="text-[22px] font-semibold leading-7 tracking-[-0.02em]">{p.name}</div>
            <Link to={`/equipos/${p.league}/${encodeURIComponent(p.team)}?temporada=${p.season}&tab=plantilla`} className="mt-1 flex items-center gap-1.5 text-label text-muted hover:text-fg">
              <TeamBadge team={p.team} size={16} /> {tn(p.team)} · {p.window === 'now' ? 'estado actual' : seasonLabel(p.season)}
            </Link>
            <div className="mt-2 inline-flex h-6 items-center border border-line px-2 text-caption font-medium text-muted">
              {role?.name}
            </div>
            {p.window === 'now' && (
              <div className="mt-1.5 text-micro text-subtle">
                Últimos {num(p.minutes, 0)} minutos · {p.this_season} partidos de 26/27{p.short_sample ? ' · muestra corta' : ''}
              </div>
            )}
          </div>
        </div>
        {seasons.length > 0 && (
          <div className="relative flex flex-wrap gap-1 border-t border-line px-4 py-2.5">
            {seasons.map((value) => {
              const active = value === (p.window === 'now' ? 'now' : p.season)
              return (
                <button
                  key={value}
                  onClick={() => setWhich(value)}
                  className={cx('h-6 rounded-full px-2 text-micro transition-colors', active ? 'bg-surface-3 text-fg' : 'text-subtle hover:text-fg')}
                >
                  {value === 'now' ? 'Ahora' : seasonLabel(value)}
                </button>
              )
            })}
          </div>
        )}
        <div className="relative grid grid-cols-2 gap-px border-t border-line bg-line">
          {[
            ['Minutos', num(p.minutes, 0)],
            ['Goles · xG', `${p.goals} · ${num(p.xg, 1)}`],
            ['Asist. · xA', `${p.assists} · ${num(p.xa, 1)}`],
            ['Nota', num(p.rating, 2)],
          ].map(([k, v]) => (
            <div key={k} className="min-w-0 bg-surface-1 px-4 py-3">
              <div className="text-micro text-subtle">{k}</div>
              <div className="num mt-0.5 text-label font-medium">{v}</div>
            </div>
          ))}
        </div>
      </Panel>

      <Panel>
        <PanelHeader title="Huella" sub={`Percentil dentro de su rol${role ? ` (${role.name.toLowerCase()})` : ''} · valores por 90 minutos`} />
        <ul className="space-y-1.5 p-4">
          {feats.map((f, i) => (
            <li key={f.key} className="grid grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_5ch] items-center gap-2 text-caption">
              <span className="text-muted">{f.label}</span>
              <span className="relative h-2 rounded-full bg-surface-3">
                <motion.span
                  className="seg absolute inset-y-0 left-0"
                  style={{ background: 'var(--accent)', opacity: 0.35 + (f.pct_role / 100) * 0.65 }}
                  initial={{ width: 0 }}
                  animate={{ width: `${f.pct_role}%` }}
                  transition={{ duration: 0.55, delay: i * 0.02, ease }}
                />
              </span>
              <span className="num text-right text-muted">{num(f.value, f.value >= 10 ? 0 : 2)}</span>
            </li>
          ))}
        </ul>
      </Panel>

      <Panel>
        <PanelHeader title="Se parece a" sub="Jugadores-temporada con el perfil más cercano en las cinco ligas" />
        <ul className="divide-y divide-line">
          {p.similar.map((s) => (
            <li key={s.player_id + s.season}>
              <button onClick={() => onSelect(s.player_id)} className="grid w-full grid-cols-[32px_minmax(0,1fr)_56px] items-center gap-2 px-4 py-2 text-left transition-colors hover:bg-surface-2">
                <PlayerPhoto name={s.name} photo={s.photo} size={30} />
                <span className="min-w-0">
                  <span className="block truncate text-label font-medium">{s.name}</span>
                  <span className="block truncate text-caption text-subtle">
                    {tn(s.team)} · {seasonLabel(s.season)} · <span className="text-muted">{roles[s.role]?.name}</span>
                  </span>
                </span>
                <span className="flex items-center gap-2">
                  <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-3">
                    <span className="seg block h-full bg-accent" style={{ width: `${s.similarity * 100}%` }} />
                  </span>
                  <span className="num w-7 text-right text-caption text-muted">{Math.round(s.similarity * 100)}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </Panel>

      {p.history.length > 1 && (
        <Panel>
          <PanelHeader title="Trayectoria" sub="Rol en cada temporada con más de 900 minutos" />
          <ol className="flex flex-wrap gap-2 p-4">
            {p.history.map((h) => (
              <li key={h.season + h.team} className="rounded-ctl bg-surface-2 px-2.5 py-1.5 text-caption">
                <span className="num text-subtle">{seasonLabel(h.season)}</span>{' '}
                <span className="text-muted">{tn(h.team)}</span>{' '}
                <span className="text-muted">{roles[h.role]?.name}</span>
              </li>
            ))}
          </ol>
        </Panel>
      )}
    </motion.div>
  )
}

export default function Players() {
  const [params, setParams] = useSearchParams()
  const rawSeason = params.get('temporada')
  const season = !rawSeason || rawSeason === 'now' ? 'now' : Number(rawSeason)
  const league = params.get('liga') ?? 'all'
  const selected = params.get('jugador')
  const [hoveredRole, setHoveredRole] = useState<string | null>(null)
  const { data, error, loading } = useApi<PlayerMap>(playersUrl(season, league))
  useCrumbs([{ label: 'Jugadores' }])

  const groups = useMemo(() => {
    if (!data) return []
    return data.roles.roles.map((role) => ({
      ...role,
      players: data.players.filter((p) => p.role === role.key).sort((a, b) => b.minutes - a.minutes),
    })).sort((a, b) => b.players.length - a.players.length)
  }, [data])
  const roleByKey = useMemo(() => Object.fromEntries(groups.map((role) => [role.key, role])), [groups])
  const selectedTeam = params.get('equipo')
  const requestedRole = params.get('rol')
  const candidates = selected ? data?.players.filter((p) => p.player_id === selected) ?? [] : []
  const mappedPlayer = candidates.find((p) => p.team === selectedTeam) ?? candidates.find((p) => p.role === requestedRole) ?? candidates[0]
  const roleKey = mappedPlayer?.role ?? requestedRole
  const role = groups.find(({ key }) => key === roleKey)

  const update = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params)
    if ('jugador' in changes) next.delete('equipo')
    for (const [key, value] of Object.entries(changes)) {
      if (value === null) next.delete(key)
      else next.set(key, value)
    }
    setParams(next)
  }
  const selectRole = (key: string | null) => {
    setHoveredRole(null)
    update({ rol: key, jugador: null })
  }
  const selectPlayer = (player: PlayerDot) => {
    setHoveredRole(null)
    const hasOtherTeam = data?.players.some((p) => p.player_id === player.player_id && p.team !== player.team)
    update({ rol: player.role, jugador: player.player_id, equipo: hasOtherTeam ? player.team : null })
  }
  const selectSimilar = (id: string) => {
    const player = data?.players.find((p) => p.player_id === id)
    if (player) selectPlayer(player)
    else update({ jugador: id })
  }

  return (
    <>
      <header className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-display">Jugadores</h1>
          {data && (
            <div className="mt-1 text-label text-muted">
              {playerCount.format(data.players.length)} jugadores · {groups.length} roles · {data.season === 'now' ? 'últimos 900 min' : seasonLabel(data.season)}
            </div>
          )}
        </div>
        {data && (
          <div className="flex w-full min-w-0 items-center gap-1.5 sm:gap-2 lg:w-auto">
            <div className="shrink-0 border border-line [&_select]:pr-7 [&_select]:pl-2">
              <Select
                label="Temporada"
                value={season}
                onChange={(value) => update({ temporada: value === 'now' ? null : value, jugador: null })}
                options={[...data.seasons.map((value) => ({ value, label: seasonLabel(value) })), { value: 'now' as const, label: 'Ahora' }]}
              />
            </div>
            <div className="shrink-0 border border-line [&_select]:pr-7 [&_select]:pl-2">
              <Select
                label="Liga"
                value={league}
                onChange={(value) => update({ liga: value === 'all' ? null : value, jugador: null })}
                options={[{ value: 'all', label: 'Todas' }, ...LEAGUE_ORDER.map((value) => ({ value, label: LEAGUES[value].short }))]}
              />
            </div>
            <PlayerSearch key={`${season}/${league}`} players={loading ? [] : data.players} onSelect={selectPlayer} />
          </div>
        )}
      </header>
      {error ? (
        <ErrorState message="No se pudieron cargar los jugadores." hint="Genera los perfiles con python -m futdata.player_styles y reinicia la API." />
      ) : !data || loading ? (
        <Skeleton className="h-[360px] w-full md:h-[560px]" />
      ) : (
        <div className="grid min-w-0 grid-cols-1 items-start gap-3 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <Panel className="min-w-0 overflow-hidden">
            <PlayerRoleMap players={data.players} groups={groups} role={role} selected={mappedPlayer} hoveredRole={hoveredRole} onHoverRole={setHoveredRole} onRole={selectRole} onPlayer={selectPlayer} />
          </Panel>
          {selected ? (
            <aside aria-label="Perfil del jugador" className="min-w-0 lg:max-h-[562px] lg:overflow-y-auto">
              <div className="mb-2 border border-line bg-surface-1">
                <BackButton onClick={() => update({ jugador: null, rol: role?.key ?? null })}>Volver</BackButton>
              </div>
              <Profile key={selected} id={selected} initialSeason={mappedPlayer ? data.season : undefined} roles={roleByKey} onSelect={selectSimilar} />
            </aside>
          ) : role ? (
            <RoleDetail role={role} onBack={() => selectRole(null)} onSelect={selectPlayer} />
          ) : (
            <RoleList groups={groups} hovered={hoveredRole} onHover={setHoveredRole} onSelect={selectRole} />
          )}
        </div>
      )}
    </>
  )
}
