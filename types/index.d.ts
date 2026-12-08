export type Item = { id: string; area: string; text: string; due?: string; isDone: boolean; answer?: string }
export type Goal = { name: string; now: number; target: number; unit: string; deadline?: string; note?: string }

declare module 'claude-code' {
  interface PluginState {
    checklist: { items: Shaped<Item[]>; pending: boolean; goals: Shaped<Goal[]> }
  }
}
