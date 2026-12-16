import { describe, expect, test } from 'claude-code/testing'

import { bar, claudeLimits, codexLimits, current, tone, untilReset } from '../hooks/limits'

describe('limits', () => {
  const reading = (primary: number) =>
    JSON.stringify({
      type: 'event_msg',
      payload: { type: 'token_count', rate_limits: { primary: { used_percent: primary, window_minutes: 300, resets_at: 1000 }, secondary: { used_percent: 5, window_minutes: 10080 } } },
    })

  test('Codex: the newest reading wins, past cut lines and null readings', () => {
    const log = [reading(10), reading(34), '{"payload":{"rate_limits":null}}', '{"payload":{"rate_li'].join('\n')
    expect(codexLimits(log)).toEqual([
      { label: '5h', pct: 34, resetsAt: 1_000_000 },
      { label: 'wk', pct: 5 },
    ])
    expect(codexLimits('{"type":"session_meta"}')).toEqual([])
  })

  test('Claude: window kinds get short names', () => {
    expect(claudeLimits([{ kind: 'five_hour', percentUsed: 23.5, resetsAt: '1970-01-01T00:00:10Z' }, { kind: 'seven_day', percentUsed: 7 }])).toEqual([
      { label: '5h', pct: 23.5, resetsAt: 10_000 },
      { label: 'wk', pct: 7 },
    ])
  })

  test('a reset window reads empty; reset times and tones', () => {
    expect(current({ label: '5h', pct: 80, resetsAt: 100 }, 200)).toEqual({ label: '5h', pct: 0 })
    expect(untilReset({ label: '5h', pct: 1, resetsAt: 130 * 60000 }, 0)).toBe('2h 10m')
    expect(untilReset({ label: 'wk', pct: 1, resetsAt: (2 * 1440 + 180) * 60000 }, 0)).toBe('2d 3h')
    expect(untilReset({ label: '5h', pct: 1 }, 0)).toBe('')
    expect([tone(50), tone(75), tone(95)]).toEqual([undefined, 'warning', 'error'])
  })
})

describe('bar', () => {
  test('fills whole cells and clamps past 100', () => {
    expect(bar(34, 10)).toEqual(['███', '░░░░░░░'])
    expect(bar(0, 4)).toEqual(['', '░░░░'])
    expect(bar(120, 4)).toEqual(['████', ''])
  })
})
