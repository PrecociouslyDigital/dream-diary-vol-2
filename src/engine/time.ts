const LONGEST_FRAME = 0.05

/**
 * Seconds from one frame to the next, from 0 to `LONGEST_FRAME`.
 * `now` can be earlier than `last`, because a frame's timestamp can predate a `performance.now()` read before it.
 */
export const frameSeconds = (last: number, now: number): number => Math.min(Math.max(now - last, 0) / 1000, LONGEST_FRAME)
