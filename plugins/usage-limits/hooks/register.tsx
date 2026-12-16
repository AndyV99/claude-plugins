import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Limit } from '../types'
import { bar, claudeLimits, codexLimits, current, tone, untilReset } from './limits'

const codex = atom({ plugin: 'usage-limits', key: 'codex' } as const, [] as Limit[])
// Bumped every minute so the reset countdowns redraw while nothing else changes.
const tick = atom({ plugin: 'usage-limits', key: 'tick' } as const, 0)

// Codex writes its limits into its session logs: read the newest log of the past week that has a reading.
async function readCodex($: EngineInterface): Promise<Limit[]> {
  const home = (await $.env.get('HOME')) ?? ''
  const root = `${(await $.env.get('CODEX_HOME')) ?? `${home}/.codex`}/sessions`
  const found = await $.process.run(['find', root, '-name', 'rollout-*.jsonl', '-mtime', '-7', '-printf', '%T@ %p\n']).catch(() => undefined)
  const files = (found?.stdout ?? '')
    .split('\n')
    .filter(Boolean)
    .map(line => ({ at: Number(line.slice(0, line.indexOf(' '))), path: line.slice(line.indexOf(' ') + 1) }))
    .sort((a, b) => b.at - a.at)
  for (const { path } of files.slice(0, 5)) {
    const tail = await $.process.run(['tail', '-n', '400', path]).catch(() => undefined)
    const limits = codexLimits(tail?.stdout ?? '')
    if (limits.length > 0) return limits
  }
  return []
}

const refresh = async ($: EngineInterface) => {
  const limits = await readCodex($)
  await update($, codex, () => limits)
  const now = await $.clock.now()
  await update($, tick, () => now)
}

export const register: Register = on => {
  let timer: { cancel: () => void } | undefined

  on('session.start', async ($, e, next) => {
    await refresh($).catch(() => undefined)
    // Codex is used outside this session, so its reading is polled too.
    timer?.cancel()
    timer = $.clock.every(60_000, () => void refresh($).catch(() => undefined))
    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    if (e.agentId === undefined) await refresh($).catch(() => undefined)
    return next(e)
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e)
    await read($, tick)
    const now = await $.clock.now()
    const usage = await $.session.usage().catch(() => undefined)
    const groups = [
      { name: 'Claude', color: 'claude' as const, limits: claudeLimits(usage?.rateLimits ?? []) },
      { name: 'Codex', color: 'suggestion' as const, limits: await read($, codex) },
    ].filter(g => g.limits.length > 0)
    if (groups.length === 0) return next(e)

    // Two windows a line, each "5h <bar> 34% 2h 10m": the bars take what the line leaves.
    const cells = Math.max(8, Math.min(30, Math.floor((e.props.bodyColumns - 46) / 2)))
    const { Box, Text } = $.ui.resolve(e)
    return (
      <Box mono flexDirection="column">
        {groups.map(g => (
          <Box key={g.name} flexDirection="row" gap={3}>
            <Text bold>{g.name.padEnd(6)}</Text>
            {g.limits.map(l => {
              const c = current(l, now)
              const [used, rest] = bar(c.pct, cells)
              return (
                <Box key={l.label} flexDirection="row" gap={1}>
                  <Text dimColor>{l.label.padStart(2)}</Text>
                  <Box flexDirection="row">
                    <Text color={tone(c.pct) ?? g.color}>{used}</Text>
                    <Text dimColor>{rest}</Text>
                  </Box>
                  <Text color={tone(c.pct)}>{`${Math.round(c.pct)}%`.padStart(4)}</Text>
                  <Text dimColor>{untilReset(c, now).padEnd(7)}</Text>
                </Box>
              )
            })}
          </Box>
        ))}
      </Box>
    )
  })
}
