import { effect, signal } from '@preact/signals'
import { actionsFor, keyOf, readKeys, readKnown, type Action, type Keys } from './actions.ts'
import { load, save } from './saved.ts'

export const keys = signal<Keys>(readKeys(load('keys')))
effect(() => save('keys', keys.value))

/** What the player has done so far. The menu only lists the keys for these. */
export const known = signal<ReadonlySet<Action>>(readKnown(load('known')))
effect(() => save('known', [...known.value]))
export const learn = (action: Action) => { if (!known.value.has(action)) known.value = new Set([...known.value, action]) }

/** The player's keys and mouse buttons. Share one between scenes, so that someone walking into the next one keeps walking. */
export type Controls = {
  /** How many times the player has started to do something since this was last asked. */
  take(action: Action): number
  isDoing(action: Action): boolean
  /** Does something once, as if the player had pressed a key. */
  tap(action: Action): void
  /** Forgets what hasn't been asked about. */
  forget(): void
}

/** For looking at a scene that nobody is playing. */
export const NO_CONTROLS: Controls = { take: () => 0, isDoing: () => false, tap() {}, forget() {} }

/** Listens for keys and buttons. Without `hasMouse`, mouse buttons are ignored, and keys can be held but not tapped. */
export const watchControls = (hasMouse: () => boolean): Controls => {
  const down = new Map<string, readonly Action[]>()
  const taps = new Map<Action, number>()
  const tap = (action: Action) => { taps.set(action, (taps.get(action) ?? 0) + 1) }
  const press = (place: string, key: string) => {
    const actions = actionsFor(keys.value, key)
    down.set(place, actions)
    if (hasMouse()) actions.forEach(tap)
  }
  addEventListener('keydown', e => {
    // Tab would otherwise move to the browser's own buttons, and Alt would open its menus.
    if (hasMouse() && (e.code === 'Tab' || e.altKey)) e.preventDefault()
    if (!e.repeat) press(e.code, keyOf(e))
  })
  addEventListener('keyup', e => {
    if (hasMouse() && e.key === 'Alt') e.preventDefault()
    down.delete(e.code)
  })
  addEventListener('mousedown', e => {
    if (!hasMouse()) return
    // The middle button would otherwise start scrolling, and the side ones would leave the page.
    if (e.button !== 0) e.preventDefault()
    press(keyOf(e), keyOf(e))
  })
  addEventListener('mouseup', e => {
    if (hasMouse() && e.button > 2) e.preventDefault()
    down.delete(keyOf(e))
  })
  addEventListener('contextmenu', e => e.preventDefault())
  addEventListener('blur', () => down.clear())
  return {
    tap,
    take(action) {
      const times = taps.get(action) ?? 0
      taps.delete(action)
      if (times > 0) learn(action)
      return times
    },
    isDoing(action) {
      const isDoing = [...down.values()].some(actions => actions.includes(action))
      if (isDoing) learn(action)
      return isDoing
    },
    forget() { taps.clear() },
  }
}

/** Waits for the player to choose a key or button, and keeps it from doing anything else. Esc chooses nothing. */
export const nextKey = () => new Promise<string | undefined>(resolve => {
  const listening = new AbortController()
  const options = { capture: true, signal: listening.signal }
  const choose = (key?: string) => { listening.abort(); resolve(key) }
  const hold = (e: Event) => { e.preventDefault(); e.stopImmediatePropagation() }
  addEventListener('keydown', e => {
    hold(e)
    // Alt or Shift may be the start of a pair, so they only count once they come up alone.
    if (e.key !== 'Alt' && e.key !== 'Shift') choose(e.code === 'Escape' ? undefined : keyOf(e))
  }, options)
  addEventListener('keyup', e => { if (e.key === 'Alt' || e.key === 'Shift') { hold(e); choose(e.key) } }, options)
  addEventListener('mousedown', e => {
    hold(e)
    const swallowing = new AbortController()
    for (const kind of ['click', 'auxclick', 'contextmenu'] as const) addEventListener(kind, hold, { capture: true, signal: swallowing.signal })
    addEventListener('mouseup', () => setTimeout(() => swallowing.abort()), { once: true, capture: true })
    choose(keyOf(e))
  }, options)
  addEventListener('blur', () => choose(), options)
})
