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
  expect((await ui.find({ type: 'Text', text: /^Now/ }))?.text).toBe('Now 2 Add routes')
  expect((await ui.find({ type: 'Text', text: /^Next/ }))?.text).toBe('Next 3 Create Stripe account')
  expect((await ui.find({ type: 'Text', text: /^• / }))?.text).toBe('• 3 Create Stripe account')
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

test('phases with sub-steps roll up, count leaves, and fold when finished', async ($, on) => {
  mock.store(on)
  on('session.cwd', () => ({ value: '/proj' }))
  on('command.register', () => ({ value: { command: 'steps' } }))
  on('tool.register', () => ({ value: { tool: 'mcp__steps__plan' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/proj', surface: 'terminal', isInteractive: true })

  const set = await $.tool.call({
    tool: 'mcp__steps__plan',
    title: 'Build it',
    steps: [
      { text: 'Setup', status: 'todo', steps: [
        { text: 'Init repo', status: 'done' },
        { text: 'Old idea', status: 'skipped' },
      ] },
      { text: 'API', status: 'todo', steps: [
        { text: 'Write schema', status: 'done' },
        { text: 'Add routes', status: 'doing' },
        { text: 'Get API key', status: 'todo', who: 'user' },
      ] },
      { text: 'Deploy', status: 'todo' },
    ],
  })
  const text = String(set.result)
  expect(text).toContain('Build it (2/6 done)')
  expect(text).toContain('✓ 1. Setup')
  expect(text).toContain('▶ 2. API')
  expect(text).toContain('    ▶ 2.2. Add routes')

  const ui = await $.ui.mount(PANE)
  expect((await ui.find({ type: 'Text', text: /^Now/ }))?.text).toBe('Now 2.2 Add routes · API')
  expect((await ui.find({ type: 'Text', text: /^Next/ }))?.text).toBe('Next 2.3 Get API key · API')
  expect((await ui.find({ type: 'Text', text: /^• / }))?.text).toBe('• 2.3 Get API key · API')
  expect((await ui.find({ type: 'Text', text: /1\. Setup/ }))?.text).toBe('✓ 1. Setup (1/2)')
  expect(await ui.find({ type: 'Text', text: /Init repo/ })).toBe(undefined)
  expect((await ui.find({ type: 'Text', text: /2\.1\. Write schema/ }))?.text).toBe('   ✓ 2.1. Write schema')
  await ui.unmount()

  const deep = await $.tool.call({
    tool: 'mcp__steps__plan',
    steps: [{ text: 'A', status: 'todo', steps: [{ text: 'B', status: 'todo', steps: [{ text: 'C', status: 'todo' }] }] }],
  })
  expect(deep.deny).toContain("step 1.1: sub-steps can't have their own sub-steps")
})

test('after a compaction the plan rides along as the last message', async ($, on) => {
  mock.store(on)
  on('command.register', () => ({ value: { command: 'steps' } }))
  on('tool.register', () => ({ value: { tool: 'mcp__steps__plan' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.compact', () => ({ messages: [{ role: 'user', text: 'summary', toolUses: [] }] }))
  await $.session.start({ cwd: '/proj', surface: 'terminal', isInteractive: true })

  const compact = () => $.session.compact({ trigger: 'auto', messages: [{ role: 'user', text: 'hi', toolUses: [] }] })
  expect((await compact()).messages?.length).toBe(1)
  await $.tool.call({ tool: 'mcp__steps__plan', ...PLAN })
  const { messages } = await compact()
  expect(messages?.length).toBe(2)
  expect(messages?.[1]?.text).toContain('▶ 2. Add routes')
})

test('the plan stays keyed to the launch folder after a cd', async ($, on) => {
  const keys: string[] = []
  on('store.get', () => ({ value: undefined }))
  on('store.set', (_, e) => (keys.push(e.key), { value: undefined }))
  on('session.cwd', () => ({ value: '/proj/sub' }))
  on('command.register', () => ({ value: { command: 'steps' } }))
  on('tool.register', () => ({ value: { tool: 'mcp__steps__plan' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/proj', surface: 'terminal', isInteractive: true })

  await $.tool.call({ tool: 'mcp__steps__plan', ...PLAN })
  expect(keys).toEqual(['plan:/proj'])
})
