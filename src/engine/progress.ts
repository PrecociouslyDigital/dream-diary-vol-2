/** Which dreams the player has already left, and the last one of them. */
export type Progress = { seen: readonly string[]; last?: string }
export const FRESH: Progress = { seen: [] }

/** Any dream can open a visit, whether or not the player has seen it. `roll` is from 0 up to 1. */
export const openingDream = <Name extends string>(dreams: readonly [Name, ...Name[]], roll: number): Name => dreams[Math.floor(roll * dreams.length)] ?? dreams[0]

/** The dreams take turns, starting after the last one. Ones the player hasn't seen go first. */
export const nextDream = <Name extends string>(dreams: readonly [Name, ...Name[]], { seen, last }: Progress): Name => {
  const from = dreams.findIndex(name => name === last) + 1
  const turns = [...dreams.slice(from), ...dreams.slice(0, from)]
  return turns.find(name => !seen.includes(name)) ?? turns[0] ?? dreams[0]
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
