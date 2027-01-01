import type { Dream, DreamScene } from './dream.ts'

/** Every scene, starting with the ones the player will reach soonest. */
export const lineUp = (dreams: readonly Dream[], { dream, scene, next }: { dream: Dream; scene: number; next: Dream }): DreamScene[] => [...new Set([
  ...dream.scenes.slice(scene), ...next.scenes, ...dreams.flatMap(d => d.scenes),
])]

/** Loads things one at a time, soonest needed first. One load can bring in several things. */
export const loadInTurn = <Key, Loaded>(load: (key: Key) => Promise<ReadonlyMap<Key, Loaded>>) => {
  const loaded = new Map<Key, Loaded>()
  let order: readonly Key[] = []
  let turn: Promise<void> | undefined
  const takeTurn = () => {
    const key = order.find(k => !loaded.has(k))
    turn = key === undefined ? undefined : load(key).then(things => {
      for (const [k, thing] of things) loaded.set(k, thing)
      takeTurn()
    })
  }
  return {
    /** What has loaded so far. It doesn't start a load. */
    get: (key: Key) => loaded.get(key),
    /** Sets the order for everything that hasn't started loading. */
    expect(keys: readonly Key[]) {
      order = keys
      if (!turn) takeTurn()
    },
    /** Loads this next, once whatever is loading now has finished. */
    async need(key: Key): Promise<Loaded> {
      this.expect([key, ...order])
      for (;;) {
        const thing = loaded.get(key)
        if (thing !== undefined) return thing
        await turn
      }
    },
  }
}
