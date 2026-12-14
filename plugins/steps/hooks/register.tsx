import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Plan, Status, Step } from '../types'

const PANE = 'steps'
const TOOL = 'mcp__steps__plan'
const STATUSES: readonly Status[] = ['todo', 'doing', 'done', 'skipped']
const plan = atom({ plugin: 'steps', key: 'plan' } as const, null, {
  shape: 'plan-1',
})

const GUIDE = `# Steps panel
The person sees a side panel with your current plan, driven by the \`${TOOL}\` tool. Use it so they never have to scroll back for the plan.
- When work will take 3 or more distinct steps, or the person asks for a plan, call it with the full plan before starting. Skip it for one- or two-step tasks.
- Each step is one concrete, checkable action in a short imperative line ("Add /login route", not "Auth stuff"). Put detail in \`note\`, not \`text\`.
- Keep exactly one step \`doing\` while you work. The moment a step is finished, mark it \`done\` and the next one \`doing\` in the same call. Don't batch check-offs.
- Steps only the person can do (create accounts, sign in, enter API keys or secrets, pay, change DNS or billing, physical actions, decisions that are theirs) get \`who: "user"\`, placed where they belong in the order. Also say in your reply exactly what you need from them.
- When the plan changes, send the revised full plan. Keep done steps; mark dropped ones \`skipped\`, don't delete them.
- Call it with no arguments to read the plan (at the start of a session, or after the conversation was compacted). Call it with \`steps: []\` to clear it once the work is finished or abandoned.`

const SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string', description: 'What the plan achieves, a few words' },
    steps: {
      type: 'array',
      description:
        'The whole plan, in order. Omit to read the current plan; [] clears it.',
      items: {
        type: 'object',
        properties: {
          text: { type: 'string', description: 'Short imperative action' },
          status: { type: 'string', enum: STATUSES },
          who: {
            type: 'string',
            enum: ['user'],
            description: 'Set when only the person can do this step',
          },
          note: { type: 'string', description: 'Optional detail or outcome' },
        },
        required: ['text', 'status'],
      },
    },
  },
}

const clip = (v: unknown, max: number) =>
  typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined

// Validates both the model's input and what an earlier session stored.
export function parsePlan(v: unknown): Plan | string {
  const { title, steps } = (v ?? {}) as Record<string, unknown>
  if (!Array.isArray(steps)) return 'steps must be an array'
  if (steps.length > 60) return 'at most 60 steps'
  const out: Step[] = []
  for (const [i, s] of steps.entries()) {
    const { text, status, who, note } = (s ?? {}) as Record<string, unknown>
    const line = clip(text, 200)
    if (!line) return `step ${i + 1}: text is required`
    if (!STATUSES.includes(status as Status))
      return `step ${i + 1}: status must be one of ${STATUSES.join(', ')}`
    const detail = clip(note, 300)
    out.push({
      text: line,
      status: status as Status,
      ...(who === 'user' ? { who: 'user' as const } : {}),
      ...(detail ? { note: detail } : {}),
    })
  }
  return { title: clip(title, 100) ?? 'Plan', steps: out }
}

const MARK: Record<Status, string> = { todo: '○', doing: '▶', done: '✓', skipped: '–' }

export function planText(p: Plan | null): string {
  if (!p) return 'No plan is set.'
  const done = p.steps.filter(s => s.status === 'done').length
  const rows = p.steps.map(
    (s, i) =>
      `${MARK[s.status]} ${i + 1}. ${s.text}${s.who ? ' [user]' : ''}${s.note ? ` (${s.note})` : ''}`,
  )
  return [`${p.title} (${done}/${p.steps.length} done)`, ...rows].join('\n')
}

// The plan is kept per project directory, so it survives restarts.
async function storeKey($: EngineInterface) {
  return `plan:${await $.session.cwd()}`
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'steps',
      description: 'Show the plan panel',
    })
    await $.tool.register({
      name: 'plan',
      title: 'Plan',
      description:
        'Set, update, read or clear the step-by-step plan shown in the person\'s side panel. Send the whole plan each time.',
      inputSchema: SCHEMA,
      isDeferred: false,
      isConcurrencySafe: true,
    })
    const saved = parsePlan(await $.store.get(await storeKey($)))
    if (typeof saved !== 'string' && saved.steps.length > 0) {
      await update($, plan, () => saved)
      void $.ui.open({ id: PANE, title: 'Plan' })
    }

    return next(e)
  })

  on('prompt.compose', async ($, e, next) => {
    const { sections } = await next(e)

    return {
      sections: [...sections, { id: 'steps:guide', text: GUIDE, scope: 'session' }],
    }
  })

  on('command.run', { command: 'steps' }, async $ => {
    await $.ui.open({ id: PANE, title: 'Plan' })

    return { text: planText(await read($, plan)) }
  })

  // Answered at tool.call: the tool only writes the panel, so no permission prompt.
  on('tool.call', { tool: TOOL }, async ($, e) => {
    if (!('steps' in e) || e.steps === undefined)
      return { result: planText(await read($, plan)) }
    const parsed = parsePlan(e)
    if (typeof parsed === 'string') return { deny: `Plan not saved: ${parsed}` }
    const value = parsed.steps.length ? parsed : null
    await update($, plan, () => value)
    if (value) {
      await $.store.set(await storeKey($), value)
      void $.ui.open({ id: PANE, title: 'Plan' })
    } else await $.store.delete(await storeKey($))

    return { result: value ? `Saved.\n${planText(value)}` : 'Plan cleared.' }
  }).catch(() => ({ deny: 'steps: the plan tool failed; the panel was not updated.' }))

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text } = $.ui.resolve(e)
    const p = await read($, plan)
    if (!p)
      return (
        <Text dimColor>No plan yet. Claude fills this in when work has several steps.</Text>
      )

    const done = p.steps.filter(s => s.status === 'done').length
    const now = p.steps.filter(s => s.status === 'doing')
    const upNext = p.steps.find(s => s.status === 'todo')
    const you = p.steps.filter(
      s => s.who === 'user' && s.status !== 'done' && s.status !== 'skipped',
    )
    const color = (s: Step) =>
      s.status === 'done'
        ? 'success'
        : s.status === 'doing'
          ? 'claude'
          : s.who
            ? 'warning'
            : undefined

    return (
      <Box flexDirection="column">
        <Text weight="bold">{p.title}</Text>
        <Text dimColor>
          {done}/{p.steps.length} done
        </Text>
        <Text> </Text>
        <Text>
          <Text color="claude" weight="bold">Now </Text>
          {now.length ? now.map(s => s.text).join('; ') : '—'}
        </Text>
        <Text>
          <Text weight="bold">Next </Text>
          {upNext ? upNext.text : '—'}
        </Text>
        {you.length > 0 && <Text> </Text>}
        {you.length > 0 && (
          <Text color="warning" weight="bold">
            Needs you
          </Text>
        )}
        {you.map(s => (
          <Text color="warning">• {s.text}</Text>
        ))}
        <Text> </Text>
        <Text weight="bold">Plan</Text>
        {p.steps.map((s, i) => (
          <Box flexDirection="column">
            <Text
              color={color(s)}
              dimColor={s.status === 'skipped'}
              strikethrough={s.status === 'skipped'}
              weight={s.status === 'doing' ? 'bold' : undefined}
            >
              {MARK[s.status]} {i + 1}. {s.text}
              {s.who ? ' (you)' : ''}
            </Text>
            {s.note && <Text dimColor>    {s.note}</Text>}
          </Box>
        ))}
      </Box>
    )
  })
}
