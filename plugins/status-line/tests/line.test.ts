import { describe, expect, test } from 'claude-code/testing'

import { cacheText, fmtTokens, pace, parseGit, runway } from '../hooks/line'

const MIN = 60000

describe('status line', () => {
  test('git: branch, ahead/behind and changed files', () => {
    expect(parseGit('## main...origin/main [ahead 1, behind 2]\n M a.ts\n?? b.ts\n')).toEqual({ branch: 'main', dirty: 2, ahead: 1, behind: 2 })
    expect(parseGit('## feat/x\n')).toEqual({ branch: 'feat/x', dirty: 0, ahead: 0, behind: 0 })
    expect(parseGit('## HEAD (no branch)\n')?.branch).toBe('detached')
    expect(parseGit('## No commits yet on main\n')?.branch).toBe('main')
    expect(parseGit('fatal: not a git repository')).toBeNull()
  })

  test('cache: countdown, warning near the end, cold with what it re-sends', () => {
    expect(cacheText({ isWarm: true, expiresAt: 52 * MIN, ttl: '1h' }, 0)).toEqual({ text: 'cache 52m', tone: undefined })
    expect(cacheText({ isWarm: true, expiresAt: 4 * MIN, ttl: '1h' }, 0).tone).toBe('warning')
    expect(cacheText({ isWarm: true, expiresAt: 98_000, ttl: '5m' }, 0)).toEqual({ text: 'cache 1m 38s', tone: undefined })
    expect(cacheText({ isWarm: true, expiresAt: 38_000, ttl: '5m' }, 0)).toEqual({ text: 'cache 38s', tone: 'warning' })
    expect(cacheText({ isWarm: true, expiresAt: 10, ttl: '5m', recacheTokens: 180_000 }, 20)).toEqual({ text: 'cache cold · next re-sends 180k', tone: 'error' })
    expect(cacheText(undefined, 0).text).toBe('')
  })

  test('runway: free tokens over recent growth, ignoring compactions', () => {
    expect(runway(100_000, [10_000, 20_000, 30_000])).toBe(10)
    expect(runway(100_000, [10_000, 90_000, 20_000, 40_000])).toBe(2)
    expect(runway(100_000, [10_000])).toBeNull()
    expect(runway(null, [1, 2])).toBeNull()
  })

  test('pace: on pace, running out, out, too early', () => {
    const H5 = 300 * MIN
    // 2h into the window at 20%: 50% by reset.
    expect(pace(20, 300 * MIN, H5, 120 * MIN)).toEqual({ text: 'on pace', tone: undefined })
    // 1h in at 50%: 100% in another hour.
    expect(pace(50, 300 * MIN, H5, 60 * MIN)).toEqual({ text: 'out in ~1h 0m', tone: 'warning' })
    expect(pace(100, 240 * MIN, H5, 60 * MIN)?.tone).toBe('error')
    expect(pace(10, 295 * MIN, H5, 5 * MIN)).toBeNull()
  })

  test('token counts', () => {
    expect([fmtTokens(950), fmtTokens(19_563), fmtTokens(1_200_000)]).toEqual(['950', '19.6k', '1.2M'])
  })
})
