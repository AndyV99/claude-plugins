export type Status = 'todo' | 'doing' | 'done' | 'skipped'
export type Step = { text: string; status: Status; who?: 'user'; note?: string }
export type Plan = { title: string; steps: Step[] }

declare module 'claude-code' {
  interface PluginState {
    steps: { plan: Shaped<Plan | null> }
  }
}
