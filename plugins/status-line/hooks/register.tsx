import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Line } from '../types'
import { cacheText, fmtTokens, pace, parseGit, runway } from './line'

const EMPTY: Line = { git: null, rtkSaved: null, history: [], free: null, cache: { text: '', tone: undefined } }
const line = atom({ plugin: 'status-line', key: 'line' } as const, EMPTY)
const load = async ($: EngineInterface): Promise<Line> => ({ ...EMPTY, ...(await read($, line)) })

// Git and rtk change outside the turn's events too, so they are read on a timer as well.
async function refreshSlow($: EngineInterface) {
  const git = await $.process.run(['git', 'status', '--porcelain=v1', '-b']).catch(() => undefined)
  const rtk = await $.process.run(['rtk', 'gain', '--format', 'json']).catch(() => undefined)
  let rtkSaved: number | null = null
  try {
    const saved = JSON.parse(rtk?.stdout ?? '')?.summary?.total_saved
    if (typeof saved === 'number') rtkSaved = saved
  } catch {
    // rtk missing or its output changed: the segment hides.
  }
  const parsed = git?.exitCode === 0 ? parseGit(git.stdout) : null
  await update($, line, l => ({ ...EMPTY, ...l, git: parsed, rtkSaved }))
}

async function refreshCache($: EngineInterface) {
  const usage = await $.session.usage().catch(() => undefined)
  const cache = cacheText(usage?.promptCache, await $.clock.now())
  const { cache: was } = await load($)
  if (was.text !== cache.text || was.tone !== cache.tone) await update($, line, l => ({ ...EMPTY, ...l, cache }))
}

export const register: Register = on => {
  let timers: { cancel: () => void }[] = []

  on('session.start', async ($, e, next) => {
    for (const t of timers) t.cancel()
    timers = [
      $.clock.every(1000, () => void refreshCache($).catch(() => undefined)),
      $.clock.every(30_000, () => void refreshSlow($).catch(() => undefined)),
    ]
    await refreshSlow($).catch(() => undefined)
    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    if (e.agentId !== undefined) return next(e)
    const usage = await $.session.usage({ breakdown: 'summary' }).catch(() => undefined)
    const tokens = usage?.context.tokens
    const freeRow = usage?.context.breakdown?.categories.find(c => c.id === 'free_space')
    const free = freeRow?.tokens ?? (tokens !== undefined && usage ? usage.context.window - tokens : null)
    await update($, line, l => ({
      ...EMPTY,
      ...l,
      free,
      history: tokens === undefined ? l.history : [...(l.history ?? []), tokens].slice(-10),
    }))
    await refreshSlow($).catch(() => undefined)
    return next(e)
  })

  on('ui.render', { component: 'StatusLine' }, async ($, e, next) => {
    const l = await load($)
    const now = await $.clock.now()
    const usage = await $.session.usage().catch(() => undefined)
    const home = (await $.env.get('HOME')) ?? ''
    const cwd = await $.session.cwd()
    const path = home !== '' && (cwd === home || cwd.startsWith(`${home}/`)) ? `~${cwd.slice(home.length)}` : cwd
    const model = await $.session.model().catch(() => '')

    const turns = runway(l.free, l.history)
    const pct = usage?.context.percent
    const five = usage?.rateLimits.find(r => r.kind === 'five_hour')
    const fiveAt = five?.resetsAt ? Date.parse(five.resetsAt) : undefined
    const fivePace = five && fiveAt !== undefined ? pace(five.percentUsed, fiveAt, 5 * 3_600_000, now) : null

    const { Box, Text } = $.ui.resolve(e)
    const segments = [
      <Box key="where" flexDirection="row" gap={1}>
        <Text color="ide">{path}</Text>
        {l.git && (
          <Text color="merged">
            {l.git.branch}
            {l.git.dirty > 0 ? ` ●${l.git.dirty}` : ''}
            {l.git.ahead > 0 ? ` ↑${l.git.ahead}` : ''}
            {l.git.behind > 0 ? ` ↓${l.git.behind}` : ''}
          </Text>
        )}
      </Box>,
      model !== '' && <Text key="model">{model}</Text>,
      l.rtkSaved !== null && (
        <Text key="rtk" color="success">
          ⚡ rtk {fmtTokens(l.rtkSaved)} saved
        </Text>
      ),
      l.cache.text !== '' && (
        <Text key="cache" color={l.cache.tone}>
          {l.cache.text}
        </Text>
      ),
      pct !== undefined && (
        <Text key="ctx" color={turns !== null && turns <= 2 ? 'error' : turns !== null && turns <= 5 ? 'warning' : undefined}>
          ctx {pct}%{turns !== null ? ` · ~${turns} ${turns === 1 ? 'turn' : 'turns'} left` : ''}
        </Text>
      ),
      five && (
        <Text key="pace" color={fivePace?.tone}>
          5h {Math.round(five.percentUsed)}%{fivePace ? ` · ${fivePace.text}` : ''}
        </Text>
      ),
    ].filter(Boolean)

    return (
      <Box flexDirection="row">
        {segments.flatMap((s, i) => (i === 0 ? [s] : [<Text key={`sep${i}`} dimColor>{' │ '}</Text>, s]))}
      </Box>
    )
  })
}
