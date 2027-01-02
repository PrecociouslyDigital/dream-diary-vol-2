import { FIELDS, type Point, type Sheet } from './form.ts'

/** Length of line, in points, that makes a signature. An X is enough. */
const NEEDED = 40
/** Seconds without drawing before the signature counts as finished. */
const PAUSE = 1.2

const { sheet: page, box } = FIELDS.find(({ as }) => as === 'signature')!

/** `line` is where the current line began. `rested` is the seconds since the last one ended. */
export type Signature = { drawn: number; line: 'in the box' | 'elsewhere' | undefined; rested: number }
export const UNSIGNED: Signature = { drawn: 0, line: undefined, rested: 0 }

/** Starts a line. It counts only if it begins in the box, so a big drawing in the narrative can run over the box without signing. */
export const press = ({ drawn }: Signature, sheet: Sheet, { x, y }: Point): Signature => {
  const isInside = sheet === page && x >= box.x && x < box.x + box.width && y >= box.y && y < box.y + box.height
  return { drawn, line: isInside ? 'in the box' : 'elsewhere', rested: 0 }
}
/** Extends the current line. */
export const drag = (signature: Signature, from: Point, to: Point): Signature =>
  signature.line === 'in the box' ? { ...signature, drawn: signature.drawn + Math.hypot(to.x - from.x, to.y - from.y) } : signature
/** Ends the current line. */
export const lift = (signature: Signature): Signature => ({ ...signature, line: undefined, rested: 0 })
/** Lets time pass. Time only counts while the crayon is up. */
export const wait = (signature: Signature, seconds: number): Signature =>
  signature.line === undefined ? { ...signature, rested: signature.rested + seconds } : signature
/** Whether there is a signature and the officer has stopped drawing. */
export const isSigned = ({ drawn, line, rested }: Signature): boolean => drawn >= NEEDED && line === undefined && rested >= PAUSE
