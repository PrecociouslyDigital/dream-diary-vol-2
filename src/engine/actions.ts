import type { Gait } from './player.ts'

/**
 * Everything the player can do with a key or a mouse button, and its usual keys.
 * A key is named by its place on the keyboard, such as `KeyW`, or is `Mouse0` and so on. `Alt+KeyR` is R while Alt is down, and `Shift+KeyR` is R while Shift is.
 */
export const USUAL_KEYS = {
  forwards: ['KeyW', 'ArrowUp'], backwards: ['KeyS', 'ArrowDown'], left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'],
  run: ['Shift'], sprint: ['Control'], sneak: ['Shift'], jump: ['Space'], 'lean left': ['KeyQ'], 'lean right': ['KeyE'],
  hit: ['Mouse0'], use: ['Mouse2'],
  fire: ['Mouse0'], aim: ['Mouse2'], magazine: ['KeyR'], 'press check': ['Alt+KeyR'], 'work the slide': ['Shift+KeyR'],
  phone: ['Tab'], touch: ['Mouse0'],
  'lean in': ['KeyW', 'ArrowUp'], 'sit back': ['KeyS', 'ArrowDown'], 'page left': ['KeyA', 'ArrowLeft'], 'page right': ['KeyD', 'ArrowRight'], draw: ['Mouse0'],
  pause: ['KeyP'],
} as const satisfies Record<string, readonly string[]>
export type Action = keyof typeof USUAL_KEYS
export const ACTIONS = Object.keys(USUAL_KEYS) as readonly Action[]
export type Keys = Readonly<Record<Action, readonly string[]>>

/** The ways someone can move in a scene need these. */
export const walkingActions = ({ walk, run, runBy, creep, leap, lean }: Gait): Action[] => [
  ...walk > 0 ? ['forwards', 'backwards', 'left', 'right'] as const : [],
  ...run === walk ? [] : runBy === 'holding' ? ['run'] as const : ['sprint'] as const,
  ...creep ? ['sneak'] as const : [], ...leap ? ['jump'] as const : [], ...lean ? ['lean left', 'lean right'] as const : [],
]

/** What can be done in each scene. Actions in one scene each need a key of their own, and any others can share. */
export type Together = readonly (readonly Action[])[]
/** Whether two actions can't share a key. */
export const clash = (together: Together, a: Action, b: Action) => a !== b && together.some(scene => scene.includes(a) && scene.includes(b))

const LETTERS = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map(letter => `Key${letter}`)
const isFree = (together: Together, keys: Keys, action: Action, key: string) => !ACTIONS.some(other => clash(together, action, other) && keys[other].includes(key))

/** Gives an action one new key. Another action that needs the same key keeps its spare one, or gets the old key in return. */
export const rebind = (together: Together, keys: Keys, action: Action, key: string): Keys => {
  const losers = ACTIONS.filter(other => clash(together, action, other) && keys[other].includes(key))
  return losers.reduce<Keys>((now, loser) => {
    const spare = now[loser].filter(k => k !== key)
    if (spare.length > 0) return { ...now, [loser]: spare }
    const free = [...keys[action], ...USUAL_KEYS[loser], ...LETTERS].find(k => k !== key && isFree(together, { ...now, [loser]: [] }, loser, k))
    return { ...now, [loser]: [free ?? key] }
  }, { ...keys, [action]: [key] })
}

/** Keys that change what another key does while they are down. */
const MODIFIERS = ['Alt', 'Shift'] as const
const modifierOf = (key: string) => MODIFIERS.find(modifier => key.startsWith(`${modifier}+`))
const without = (key: string, modifier: string) => key.slice(modifier.length + 1)
/** What a key does. Alt or Shift and a key does what the key does alone, unless the two of them do something else. */
export const actionsFor = (keys: Keys, key: string): Action[] => {
  const exactly = ACTIONS.filter(action => keys[action].includes(key))
  const modifier = modifierOf(key)
  return exactly.length > 0 || !modifier ? exactly : actionsFor(keys, without(key, modifier))
}

type Pressed = { code: string; altKey: boolean; shiftKey: boolean } | { button: number }
/** Names the key or button in an event. Left and right Shift count as one key, and so do Control and Alt. */
export const keyOf = (event: Pressed): string => {
  if ('button' in event) return `Mouse${event.button}`
  const code = event.code.replace(/^(Shift|Control|Alt|Meta)(Left|Right)$/, '$1')
  return [...event.altKey && code !== 'Alt' ? ['Alt'] : [], ...event.shiftKey && code !== 'Shift' ? ['Shift'] : [], code].join('+')
}

const isAction = (name: unknown): name is Action => typeof name === 'string' && name in USUAL_KEYS
const record = (saved: unknown) => typeof saved === 'object' && saved !== null ? saved as Record<string, unknown> : {}

/** Reads saved keys. Any that are missing or make no sense go back to the usual ones. */
export const readKeys = (saved: unknown): Keys => Object.fromEntries(ACTIONS.map(action => {
  const found = record(saved)[action]
  return [action, Array.isArray(found) && found.length > 0 && found.every(key => typeof key === 'string') ? found : USUAL_KEYS[action]]
})) as unknown as Keys
/** Reads the saved list of actions the player has done. */
export const readKnown = (saved: unknown): ReadonlySet<Action> => new Set(Array.isArray(saved) ? saved.filter(isAction) : [])

const MOUSE: Readonly<Record<string, string>> = { Mouse0: 'left click', Mouse1: 'middle click', Mouse2: 'right click', Mouse3: 'back button', Mouse4: 'forward button' }
const ARROWS: Readonly<Record<string, string>> = { ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→' }
/** What to call a key on screen. `layout` is the player's own keyboard, for browsers that share it. */
export const nameOf = (key: string, layout?: ReadonlyMap<string, string>): string => modifierOf(key)
  ? `${modifierOf(key)!.toLowerCase()} + ${nameOf(without(key, modifierOf(key)!), layout)}`
  : MOUSE[key] ?? ARROWS[key] ?? layout?.get(key) ?? key.replace(/^(Key|Digit)/, '').replace(/([a-z])([A-Z0-9])/g, '$1 $2').toLowerCase()
