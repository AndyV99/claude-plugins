import type { Limit } from '../types'

const windowLabel = (minutes: number) => (minutes >= 10080 ? 'wk' : minutes % 60 === 0 ? `${minutes / 60}h` : `${minutes}m`)

// Claude's windows as $.session.usage() reports them.
export const claudeLimits = (windows: readonly { kind: string; percentUsed: number; resetsAt?: string }[]): Limit[] =>
  windows.map(w => ({
    label: w.kind === 'five_hour' ? '5h' : w.kind === 'seven_day' ? 'wk' : w.kind.replace(/_/g, ' '),
    pct: w.percentUsed,
    ...(w.resetsAt ? { resetsAt: Date.parse(w.resetsAt) } : {}),
  }))

type CodexWindow = { used_percent?: number; window_minutes?: number; resets_at?: number } | null | undefined

// The newest rate_limits reading in a Codex rollout log (its token_count events), or [] when it has none.
export function codexLimits(text: string): Limit[] {
  const lines = text.split('\n')
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i] ?? ''
    if (!line.includes('"rate_limits"')) continue
    try {
      const r = JSON.parse(line)?.payload?.rate_limits as { primary?: CodexWindow; secondary?: CodexWindow } | null | undefined
      const windows = [r?.primary, r?.secondary].filter(w => typeof w?.used_percent === 'number')
      if (windows.length > 0)
        return windows.map(w => ({
          label: windowLabel(w?.window_minutes ?? 0),
          pct: w?.used_percent ?? 0,
          ...(w?.resets_at ? { resetsAt: w.resets_at * 1000 } : {}),
        }))
    } catch {
      // A line cut short by tail or a write in progress: try the one before.
    }
  }
  return []
}

// A reading is from the last response; once its window has reset, nothing of it is used.
export const current = (l: Limit, now: number): Limit => (l.resetsAt !== undefined && l.resetsAt <= now ? { label: l.label, pct: 0 } : l)

export function untilReset(l: Limit, now: number): string {
  if (l.resetsAt === undefined || l.resetsAt <= now) return ''
  const m = Math.ceil((l.resetsAt - now) / 60000)
  if (m >= 1440) return `${Math.floor(m / 1440)}d ${Math.floor((m % 1440) / 60)}h`
  return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`
}

export const tone = (pct: number) => (pct >= 90 ? ('error' as const) : pct >= 75 ? ('warning' as const) : undefined)

// A bar of `cells` cells: the used part and the rest, in whole cells.
export function bar(pct: number, cells: number): [string, string] {
  const full = Math.round((Math.min(100, Math.max(0, pct)) / 100) * cells)
  return ['█'.repeat(full), '░'.repeat(cells - full)]
}
