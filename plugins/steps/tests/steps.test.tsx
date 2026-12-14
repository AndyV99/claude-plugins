import { expect, mock, test } from 'claude-code/testing'

const PANE = {
  plugin: 'steps',
  component: 'Pane',
  requestId: 'steps',
  surface: 'terminal',
  props: {
    title: 'Plan',
    isFocused: false,
    bodyColumns: 60,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 30 },
    view: {},
  },
} as const

const PLAN = {
  title: 'Ship the API',
  steps: [
    { text: 'Write schema', status: 'done' },
    { text: 'Add routes', status: 'doing' },
    { text: 'Create Stripe account', status: 'todo', who: 'user' },
    { text: 'Deploy', status: 'todo' },
  ],
}

test('a plan the model sets is drawn, stored per project, and read back', async ($, on) => {
  mock.store(on)
  on('session.cwd', () => ({ value: '/proj' }))
  on('command.register', () => ({ value: { command: 'steps' } }))
  on('tool.register', () => ({ value: { tool: 'mcp__steps__plan' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))

  await $.session.start({ cwd: '/proj', surface: 'terminal', isInteractive: true })
  const set = await $.tool.call({ tool: 'mcp__steps__plan', ...PLAN })
  expect(String(set.result)).toContain('1/4 done')

  const ui = await $.ui.mount(PANE)
  expect((await ui.find({ type: 'Text', text: /^Now/ }))?.text).toBe('Now Add routes')
  expect((await ui.find({ type: 'Text', text: /^Next/ }))?.text).toBe('Next Create Stripe account')
  expect((await ui.find({ type: 'Text', text: /^• / }))?.text).toBe('• Create Stripe account')
  await ui.unmount()

  const got = await $.tool.call({ tool: 'mcp__steps__plan' })
  expect(String(got.result)).toContain('▶ 2. Add routes')

  const bad = await $.tool.call({ tool: 'mcp__steps__plan', steps: [{ text: 'x', status: 'nope' }] })
  expect(bad.deny).toContain('status must be one of')

  const cleared = await $.tool.call({ tool: 'mcp__steps__plan', steps: [] })
  expect(String(cleared.result)).toBe('Plan cleared.')
  expect(String((await $.tool.call({ tool: 'mcp__steps__plan' })).result)).toBe('No plan is set.')
})

test('a plan from an earlier session is restored at start', async ($, on) => {
  mock.store(on, { 'plan:/proj': PLAN })
  on('session.cwd', () => ({ value: '/proj' }))
  on('command.register', () => ({ value: { command: 'steps' } }))
  on('tool.register', () => ({ value: { tool: 'mcp__steps__plan' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))

  await $.session.start({ cwd: '/proj', surface: 'terminal', isInteractive: true })
  const ui = await $.ui.mount(PANE)
  expect((await ui.find({ type: 'Text', text: /done$/ }))?.text).toBe('1/4 done')
  await ui.unmount()
})
