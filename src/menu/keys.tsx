import { signal } from '@preact/signals'
import { ACTIONS, nameOf, rebind, USUAL_KEYS, type Action, type Together } from '../engine/actions.ts'
import { keys, known, nextKey } from '../engine/controls.ts'

type Keyboard = { getLayoutMap?(): Promise<ReadonlyMap<string, string>> }
const layout = signal<ReadonlyMap<string, string> | undefined>(undefined)
// Only some browsers share the player's layout. The others show what a US keyboard has in the same place.
void (navigator as { keyboard?: Keyboard }).keyboard?.getLayoutMap?.().then(map => { layout.value = map }).catch(() => undefined)

/** The action that is waiting for a new key. */
const waiting = signal<Action | undefined>(undefined)
const change = async (together: Together, action: Action) => {
  waiting.value = action
  const key = await nextKey()
  waiting.value = undefined
  if (key) keys.value = rebind(together, keys.value, action, key)
}

const Key = ({ action, together }: { action: Action; together: Together }) => (
  <li>
    <span>{action}</span>
    <button class={waiting.value === action ? 'waiting' : ''} onClick={() => void change(together, action)}>
      {waiting.value === action ? '…' : keys.value[action].map(key => nameOf(key, layout.value)).join(' or ')}
    </button>
  </li>
)

/** The keys for everything the player has done so far. */
export const Keys = ({ together }: { together: Together }) => {
  const found = ACTIONS.filter(action => known.value.has(action))
  if (found.length === 0) return null
  const isChanged = found.some(action => keys.value[action].join() !== USUAL_KEYS[action].join())
  return (
    <ul class="keys">
      {found.map(action => <Key key={action} action={action} together={together} />)}
      {isChanged && <li><button onClick={() => { keys.value = { ...USUAL_KEYS } }}>reset</button></li>}
    </ul>
  )
}
