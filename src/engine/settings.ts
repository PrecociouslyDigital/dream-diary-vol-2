import { effect, signal } from '@preact/signals'
import { load, save } from './saved.ts'

/** Each one runs from 0 to 1. */
export type Setting = 'sfx' | 'music' | 'mouse sensitivity'
const DEFAULTS: Record<Setting, number> = { sfx: 0.8, music: 0.8, 'mouse sensitivity': 0.5 }

const read = (saved: unknown): Record<Setting, number> => {
  const found = typeof saved === 'object' && saved !== null ? saved as Record<string, unknown> : {}
  const pick = (setting: Setting) => {
    const value = found[setting]
    return typeof value === 'number' && value >= 0 && value <= 1 ? value : DEFAULTS[setting]
  }
  return { sfx: pick('sfx'), music: pick('music'), 'mouse sensitivity': pick('mouse sensitivity') }
}

export const settings = signal(read(load('settings')))
effect(() => save('settings', settings.value))
