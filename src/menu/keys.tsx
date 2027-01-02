import { signal } from '@preact/signals'
import { ACTIONS, nameOf, rebind, USUAL_KEYS, type Action } from '../engine/actions.ts'
import { keys, known, nextKey } from '../engine/controls.ts'

type Keyboard = { getLayoutMap?(): Promise<ReadonlyMap<string, string>> }
const layout = signal<ReadonlyMap<string, string> | undefined>(undefined)
// Only some browsers share the player's layout. The others show what a US keyboard has in the same place.
void (navigator as { keyboard?: Keyboard }).keyboard?.getLayoutMap?.().then(map => { layout.value = map }).catch(() => undefined)

/** The action that is waiting for a new key. */
const waiting = signal<Action | undefined>(undefined)
const change = async (action: Action) => {
  waiting.value = action
  const key = await nextKey()
  waiting.value = undefined
  if (key) keys.value = rebind(keys.value, action, key)
}

const Key = ({ action }: { action: Action }) => (
  <li>
    <span>{action}</span>
    <button class={waiting.value === action ? 'waiting' : ''} onClick={() => void change(action)}>
      {waiting.value === action ? '…' : keys.value[action].map(key => nameOf(key, layout.value)).join(' or ')}
    </button>
  </li>
)

/** The keys for everything the player has done so far. */
export const Keys = () => {
  const found = ACTIONS.filter(action => known.value.has(action))
  if (found.length === 0) return null
  const isChanged = found.some(action => keys.value[action].join() !== USUAL_KEYS[action].join())
  return (
    <ul class="keys">
      {found.map(action => <Key key={action} action={action} />)}
      {isChanged && <li><button onClick={() => { keys.value = { ...USUAL_KEYS } }}>reset</button></li>}
    </ul>
  )
}
