/** Which dreams the player has already left, and the last one of them. */
export type Progress = { seen: readonly string[]; last?: string }
export const FRESH: Progress = { seen: [] }

/** Any dream can open a visit, whether or not the player has seen it. `roll` is from 0 up to 1. */
export const openingDream = <Name extends string>(dreams: readonly [Name, ...Name[]], roll: number): Name => dreams[Math.floor(roll * dreams.length)] ?? dreams[0]

/** Picks from the dreams the player hasn't seen yet, but never the one they just left. `roll` is from 0 up to 1. */
export const nextDream = <Name extends string>(dreams: readonly [Name, ...Name[]], { seen, last }: Progress, roll: number): Name => {
  const others = dreams.filter(name => name !== last)
  const unseen = others.filter(name => !seen.includes(name))
  const choices = unseen.length > 0 ? unseen : others
  return choices[Math.floor(roll * choices.length)] ?? dreams[0]
}

/** Marks a dream as seen. Once every dream has been seen, they all count as new again. */
export const leave = (dreams: readonly string[], { seen }: Progress, left: string): Progress => {
  const now = [...new Set([...seen, left])]
  return { seen: dreams.every(name => now.includes(name)) ? [] : now, last: left }
}

export const readProgress = (saved: unknown): Progress => {
  if (typeof saved !== 'object' || saved === null) return FRESH
  const { seen, last } = saved as Record<string, unknown>
  if (!Array.isArray(seen)) return FRESH
  return { seen: seen.filter(name => typeof name === 'string'), ...typeof last === 'string' ? { last } : {} }
}
