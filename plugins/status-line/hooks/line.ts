import type { Git, Tone } from '../types'

export const fmtTokens = (n: number) => (n < 1000 ? `${n}` : n < 1e6 ? `${+(n / 1e3).toFixed(1)}k` : `${+(n / 1e6).toFixed(1)}M`)

export function fmtDuration(ms: number): string {
  const m = Math.ceil(ms / 60000)
  if (m >= 1440) return `${Math.floor(m / 1440)}d ${Math.floor((m % 1440) / 60)}h`
  return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`
}

// `git status --porcelain=v1 -b`: the branch line, then one line per changed file.
export function parseGit(out: string): Git | null {
  const [head, ...files] = out.split('\n').filter(Boolean)
  if (!head?.startsWith('## ')) return null
  const m = /^## (?:No commits yet on )?(.+?)(?:\.\.\.\S+)?(?: \[(.+)\])?$/.exec(head)
  const branch = m?.[1] === 'HEAD (no branch)' ? 'detached' : (m?.[1] ?? '?')
  const count = (word: string) => Number(new RegExp(`${word} (\\d+)`).exec(m?.[2] ?? '')?.[1] ?? 0)
  return { branch, dirty: files.length, ahead: count('ahead'), behind: count('behind') }
}

type Cache = { isWarm: boolean; expiresAt?: number; ttl: '5m' | '1h'; recacheTokens?: number }

// Warm: the time left before the cache goes cold, yellow near the end. Cold: what the next message re-sends.
export function cacheText(c: Cache | undefined, now: number): { text: string; tone: Tone } {
  if (c === undefined) return { text: '', tone: undefined }
  const left = c.isWarm && c.expiresAt !== undefined ? c.expiresAt - now : 0
  if (left <= 0) return { text: `cache cold${c.recacheTokens ? ` · next re-sends ${fmtTokens(c.recacheTokens)}` : ''}`, tone: 'error' }
  const ttl = c.ttl === '1h' ? 3_600_000 : 300_000
  const s = Math.ceil(left / 1000)
  const text = s >= 120 ? `cache ${Math.ceil(s / 60)}m` : s >= 60 ? `cache ${Math.floor(s / 60)}m ${s % 60}s` : `cache ${s}s`
  return { text, tone: left <= Math.min(300_000, ttl * 0.2) ? 'warning' : undefined }
}

// Turns left: tokens to compaction over the average growth of the last five turns that grew.
export function runway(free: number | null, history: readonly number[]): number | null {
  if (free === null) return null
  const growth = history
    .slice(1)
    .map((t, i) => t - (history[i] ?? t))
    .filter(d => d > 0)
    .slice(-5)
  if (growth.length === 0) return null
  return Math.max(0, Math.floor(free / (growth.reduce((a, b) => a + b, 0) / growth.length)))
}

// Whether the window lasts to its reset at its average rate so far; null too early to tell.
// shortcut: the window's average rate, so a burst late in the window shows slowly; sample recent readings if that matters.
export function pace(pct: number, resetsAt: number, windowMs: number, now: number): { text: string; tone: Tone } | null {
  if (pct >= 100) return { text: `out · back in ${fmtDuration(resetsAt - now)}`, tone: 'error' }
  const elapsed = now - (resetsAt - windowMs)
  if (elapsed < 15 * 60000 || pct < 3 || resetsAt <= now) return null
  const rate = pct / elapsed
  if (pct + rate * (resetsAt - now) <= 100) return { text: 'on pace', tone: undefined }
  const out = (100 - pct) / rate
  return { text: `out in ~${fmtDuration(out)}`, tone: out < 30 * 60000 ? 'error' : 'warning' }
}
