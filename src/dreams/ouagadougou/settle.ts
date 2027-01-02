/** How many seconds someone has stood still and looked at the arch. */
export type Gaze = number
export const BEGINNING: Gaze = 0

const SETTLES_AFTER = 7
/** Metres a second. Slower than this is standing still. */
const STILL = 0.15
/** How far someone can turn from the arch and still be looking at it, as a cosine. It is small so that some of the arch stays on screen after the view narrows. */
const IN_VIEW = Math.cos(18 * Math.PI / 180)
const NARROWS = { after: 1, by: 26 } as const

/** The longest the plaza lasts, in seconds. */
export const PATIENCE = 180

/** `facing` is the cosine of the angle between the way someone looks and the way to the arch. */
export type Moment = { seconds: number; speed: number; facing: number }

/** The gaze after one more moment. Walking or looking away starts it over. */
export const look = (gaze: Gaze, { seconds, speed, facing }: Moment): Gaze => speed < STILL && facing > IN_VIEW ? gaze + seconds : BEGINNING
/** Whether they have looked long enough. */
export const isSettled = (gaze: Gaze) => gaze >= SETTLES_AFTER
/** How many degrees to narrow the view. This hints that looking at the arch is the way on. */
export const narrowedBy = (gaze: Gaze): number => NARROWS.by * Math.min(1, Math.max(0, gaze - NARROWS.after) / (SETTLES_AFTER - NARROWS.after)) ** 2
