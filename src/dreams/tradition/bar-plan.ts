import type { Metres } from '../../engine/dream.ts'
import type { Sheet } from './form.ts'

// The player sits on the +z bench and faces -z, where the partner sits. Distances are in metres.
export const TABLE = { top: 0.749, near: 0.4, far: -0.39, left: -0.65, right: 0.69 }
export const SEAT = 0.49
/** How far along z the partner's hips are. */
export const HER = -0.72
export const PLAYER = { feet: [0, 0, 0.66] as Metres, eyes: 1.19, turns: 75 }

/** US letter */
export const LETTER = { width: 0.2159, height: 0.2794 }
/** The middle of each sheet on the table. */
export const SHEET_AT: Record<Sheet, { x: number; z: number; turn: number }> = {
  facts: { x: -0.172, z: 0.2, turn: 1.6 },
  narrative: { x: 0.172, z: 0.205, turn: -1.1 },
}
export const ROOM = { left: -0.78, right: 6.4, back: -7.2, front: 2.6, ceiling: 2.75 }
