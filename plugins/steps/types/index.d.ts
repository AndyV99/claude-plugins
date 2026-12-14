export type Status = 'todo' | 'doing' | 'done' | 'skipped'
export type SubStep = { text: string; status: Status; who?: 'user'; note?: string }
export type Step = SubStep & { steps?: SubStep[] }
export type Plan = { title: string; steps: Step[] }

declare module 'claude-code' {
  interface PluginState {
    steps: { plan: Shaped<Plan | null> }
  }
}
