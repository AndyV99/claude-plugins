import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'

import type { Plan, Status, Step, SubStep } from '../types'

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
- For bigger work (about 6+ steps), group them into phases: a parent step with \`steps\`, its sub-steps (one level only). Each sub-step is the concrete action; the parent names the phase. A parent's status is computed from its sub-steps, so just update the sub-steps.
- Keep exactly one step \`doing\` while you work. The moment a step is finished, mark it \`done\` and the next one \`doing\` in the same call. Don't batch check-offs.
- Steps only the person can do (create accounts, sign in, enter API keys or secrets, pay, change DNS or billing, physical actions, decisions that are theirs) get \`who: "user"\`, placed where they belong in the order. Also say in your reply exactly what you need from them.
- When the plan changes, send the revised full plan. Keep done steps; mark dropped ones \`skipped\`, don't delete them.
- Call it with no arguments to read the plan at the start of a session. After a compaction the plan is re-sent to you as the last message. Call it with \`steps: []\` to clear it once the work is finished or abandoned.`

const STEP_PROPS = {
  text: { type: 'string', description: 'Short imperative action' },
  status: { type: 'string', enum: STATUSES },
  who: {
    type: 'string',
    enum: ['user'],
    description: 'Set when only the person can do this step',
  },
  note: { type: 'string', description: 'Optional detail or outcome' },
}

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
          ...STEP_PROPS,
          steps: {
            type: 'array',
            description:
              "Optional sub-steps of this phase, in order (no deeper nesting). The phase's status is computed from them.",
            items: { type: 'object', properties: STEP_PROPS, required: ['text', 'status'] },
          },
        },
        required: ['text', 'status'],
      },
    },
  },
}

const clip = (v: unknown, max: number) =>
  typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined

// A phase is done when every sub-step is done or skipped, under way once any is.
export function rollUp(given: Status, subs: SubStep[]): Status {
  if (subs.every(c => c.status === 'skipped')) return 'skipped'
  if (subs.every(c => c.status === 'done' || c.status === 'skipped')) return 'done'
  if (subs.some(c => c.status !== 'todo')) return 'doing'
  return given === 'doing' ? 'doing' : 'todo'
}

function parseStep(v: unknown, at: string, isSub: boolean): Step | string {
  const { text, status, who, note, steps } = (v ?? {}) as Record<string, unknown>
  const line = clip(text, 200)
  if (!line) return `step ${at}: text is required`
  if (!STATUSES.includes(status as Status))
    return `step ${at}: status must be one of ${STATUSES.join(', ')}`
  const detail = clip(note, 300)
  const step: Step = {
    text: line,
    status: status as Status,
    ...(who === 'user' ? { who: 'user' as const } : {}),
    ...(detail ? { note: detail } : {}),
  }
  if (steps === undefined || (Array.isArray(steps) && steps.length === 0)) return step
  if (isSub) return `step ${at}: sub-steps can't have their own sub-steps`
  if (!Array.isArray(steps)) return `step ${at}: steps must be an array`
  if (steps.length > 20) return `step ${at}: at most 20 sub-steps`
  const subs: SubStep[] = []
  for (const [j, c] of steps.entries()) {
    const sub = parseStep(c, `${at}.${j + 1}`, true)
    if (typeof sub === 'string') return sub
    subs.push(sub)
  }
  return { ...step, status: rollUp(step.status, subs), steps: subs }
}

// Validates both the model's input and what an earlier session stored.
export function parsePlan(v: unknown): Plan | string {
  const { title, steps } = (v ?? {}) as Record<string, unknown>
  if (!Array.isArray(steps)) return 'steps must be an array'
  if (steps.length > 60) return 'at most 60 steps'
  const out: Step[] = []
  for (const [i, s] of steps.entries()) {
    const step = parseStep(s, `${i + 1}`, false)
    if (typeof step === 'string') return step
    out.push(step)
  }
  return { title: clip(title, 100) ?? 'Plan', steps: out }
}

type Leaf = { step: SubStep; label: string; phase?: string }

// The steps that are actual work: sub-steps, or a step that has none.
function leaves(p: Plan): Leaf[] {
  return p.steps.flatMap((s, i): Leaf[] =>
    s.steps?.length
      ? s.steps.map((c, j) => ({ step: c, label: `${i + 1}.${j + 1}`, phase: s.text }))
      : [{ step: s, label: `${i + 1}` }],
  )
}

const progress = (p: Plan) => {
  const all = leaves(p)
  return `${all.filter(l => l.step.status === 'done').length}/${all.length} done`
}

const MARK: Record<Status, string> = { todo: '○', doing: '▶', done: '✓', skipped: '–' }

export function planText(p: Plan | null): string {
  if (!p) return 'No plan is set.'
  const line = (s: SubStep, label: string, pad: string) =>
    `${pad}${MARK[s.status]} ${label}. ${s.text}${s.who ? ' [user]' : ''}${s.note ? ` (${s.note})` : ''}`
  const rows = p.steps.flatMap((s, i) => [
    line(s, `${i + 1}`, ''),
    ...(s.steps ?? []).map((c, j) => line(c, `${i + 1}.${j + 1}`, '    ')),
  ])
  return [`${p.title} (${progress(p)})`, ...rows].join('\n')
}

// The plan is kept per launch directory, so it survives restarts; not $.session.cwd(), which follows `cd`.
let storeKey = ''

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    storeKey = `plan:${e.cwd}`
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
    const saved = parsePlan(await $.store.get(storeKey))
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

  // Compaction summarizes away the plan calls; hand the model its plan back as the last message.
  on('session.compact', async ($, e, next) => {
    const done = await next(e)
    // precompute's result is installed later by an auto compaction, which comes back through here.
    if (done.skip !== undefined || e.agentId || e.trigger === 'precompute') return done
    const p = await read($, plan)
    if (!p) return done
    const text = `Your steps plan, kept across this compaction (also shown in the person's side panel). Continue from it and keep it current with ${TOOL}:\n${planText(p)}`

    return { ...done, messages: [...done.messages, { role: 'user', text, toolUses: [] }] }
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
      await $.store.set(storeKey, value)
      void $.ui.open({ id: PANE, title: 'Plan' })
    } else await $.store.delete(storeKey)

    return { result: value ? `Saved.\n${planText(value)}` : 'Plan cleared.' }
  }).catch(() => ({ deny: 'steps: the plan tool failed; the panel was not updated.' }))

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text } = $.ui.resolve(e)
    const p = await read($, plan)
    if (!p)
      return (
        <Text dimColor>No plan yet. Claude fills this in when work has several steps.</Text>
      )

    const all = leaves(p)
    const now = all.filter(l => l.step.status === 'doing')
    const upNext = all.find(l => l.step.status === 'todo')
    const you = all.filter(
      l => l.step.who === 'user' && l.step.status !== 'done' && l.step.status !== 'skipped',
    )
    const color = (s: SubStep) =>
      s.status === 'done'
        ? 'success'
        : s.status === 'doing'
          ? 'claude'
          : s.who
            ? 'warning'
            : undefined
    const named = (l: Leaf) => `${l.label} ${l.step.text}${l.phase ? ` · ${l.phase}` : ''}`
    const row = (s: SubStep, label: string, pad: string, count = '') => (
      <Box flexDirection="column">
        <Text
          color={color(s)}
          dimColor={s.status === 'skipped'}
          strikethrough={s.status === 'skipped'}
          weight={s.status === 'doing' ? 'bold' : undefined}
        >
          {pad}
          {MARK[s.status]} {label}. {s.text}
          {s.who ? ' (you)' : ''}
          {count}
        </Text>
        {s.note && (
          <Text dimColor>
            {pad}    {s.note}
          </Text>
        )}
      </Box>
    )

    return (
      <Box flexDirection="column">
        <Text weight="bold">{p.title}</Text>
        <Text dimColor>{progress(p)}</Text>
        <Text> </Text>
        <Text>
          <Text color="claude" weight="bold">Now </Text>
          {now.length ? now.map(named).join('; ') : '—'}
        </Text>
        <Text>
          <Text weight="bold">Next </Text>
          {upNext ? named(upNext) : '—'}
        </Text>
        {you.length > 0 && <Text> </Text>}
        {you.length > 0 && (
          <Text color="warning" weight="bold">
            Needs you
          </Text>
        )}
        {you.map(l => (
          <Text color="warning">• {named(l)}</Text>
        ))}
        <Text> </Text>
        <Text weight="bold">Plan</Text>
        {p.steps.map((s, i) => {
          const subs = s.steps ?? []
          // A finished phase folds to one row, keeping long plans short.
          const isOpen = s.status !== 'done' && s.status !== 'skipped'
          const count = subs.length
            ? ` (${subs.filter(c => c.status === 'done').length}/${subs.length})`
            : ''

          return (
            <Box flexDirection="column">
              {row(s, `${i + 1}`, '', count)}
              {isOpen && subs.map((c, j) => row(c, `${i + 1}.${j + 1}`, '   '))}
            </Box>
          )
        })}
      </Box>
    )
  })
}
