export type Item = { id: string; area: string; text: string; due?: string; isDone: boolean; answer?: string }

declare module 'claude-code' {
  interface PluginState {
    checklist: { items: Shaped<Item[]>; pending: boolean }
  }
}
