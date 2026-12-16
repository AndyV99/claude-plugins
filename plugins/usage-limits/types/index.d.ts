// One usage-limit window: its short name, the share used (0-100) and when it resets (epoch ms).
export type Limit = { label: string; pct: number; resetsAt?: number }

declare module 'claude-code' {
  interface PluginState {
    'usage-limits': { codex: Limit[]; tick: number }
  }
}
