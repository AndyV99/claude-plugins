export type Git = { branch: string; dirty: number; ahead: number; behind: number }
export type Tone = 'warning' | 'error' | undefined
export type Line = {
  git: Git | null
  rtkSaved: number | null
  // Context tokens after each main turn, newest last: what a turn adds.
  history: number[]
  // Tokens left before compaction, as of the last turn.
  free: number | null
  // The cache segment as drawn, so the per-second timer redraws only when it changes.
  cache: { text: string; tone: Tone }
}

declare module 'claude-code' {
  interface PluginState {
    'status-line': { line: Line }
  }
}
