/** The dreamer wrote these lines. `at` is the second each one starts. */
const LINES = [{ at: 1.8, says: 'Your first one is always in crayon' }, { at: 6.6, says: 'It\'s tradition' }] as const

/** What she says between two moments, in seconds since the player arrived. */
export const saidBetween = (from: number, to: number): readonly string[] => LINES.filter(({ at }) => at > from && at <= to).map(({ says }) => says)
