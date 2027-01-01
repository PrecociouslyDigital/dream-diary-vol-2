/** How many seconds someone has stood still and looked at the view. */
export type Gaze = number
export const BEGINNING: Gaze = 0

const SETTLES_AFTER = 7
/** Metres a second. Slower than this is standing still. */
const STILL = 0.15
/** How far someone can turn from the arch and still be looking at the view, as a cosine. */
const IN_VIEW = Math.cos(50 * Math.PI / 180)

/** The longest the plaza lasts, in seconds. */
export const PATIENCE = 180

/** `facing` is the cosine of the angle between the way someone looks and the way to the arch. */
export type Moment = { seconds: number; speed: number; facing: number }

/** The gaze after one more moment. Walking or looking away starts it over. */
export const look = (gaze: Gaze, { seconds, speed, facing }: Moment): Gaze => speed < STILL && facing > IN_VIEW ? gaze + seconds : BEGINNING
/** Whether they have looked long enough. */
export const isSettled = (gaze: Gaze) => gaze >= SETTLES_AFTER
