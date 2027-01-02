import { Euler, MathUtils, Matrix4, Quaternion, Vector3 } from 'three'
import type { Metres, Shot } from '../../engine/dream.ts'
import { matrix } from '../../engine/kit.ts'
import type { Solid } from '../../engine/physics.ts'

/** The field of view in the station, the mall and the plaza, so that walking between them never zooms. It was chosen for the view from the café. */
export const FOV = 52

/** Two flights of stairs side by side. Between them, the landing bends around in half a circle. Measured from the middle of that circle, with both flights running along +z. The lower one is at +x. */
export const STAIRS = { wide: 3, wall: 0.3, run: 6.6, rise: 3.6, steps: 22, head: 2.9 } as const
/** The middle of each flight along x. */
export const LOWER = (STAIRS.wall + STAIRS.wide) / 2
export const UPPER = -LOWER
const SIDE = STAIRS.wall / 2 + STAIRS.wide

const VAULT_PIECES = 30
const SPRINGING = STAIRS.head - STAIRS.wide / 2
/** The ceiling over each flight is a round vault, like a tunnel on the London Underground. This is its outline, from one side to the other: metres from the middle, and metres up from the step below. */
export const VAULT: readonly (readonly [across: number, up: number])[] = Array.from({ length: VAULT_PIECES + 1 }, (_, i) => {
  const angle = Math.PI * (1 - i / VAULT_PIECES)
  return [Math.cos(angle) * STAIRS.wide / 2, SPRINGING + Math.sin(angle) * STAIRS.wide / 2]
})
/** Where the upper flight comes out through a floor, its ceiling ends at a flat wall. This is how tall that wall is at the top of the vault. */
const LINTEL = 0.14
/** How far that wall is along the flight, from the landing. Past it, the hole in the floor is as wide as the stairs. */
export const OPENS_AT = (STAIRS.rise - LINTEL - STAIRS.head) / STAIRS.rise * STAIRS.run

type Corner = Metres
/** A raised frame around one of the arched openings. It starts `gap` metres out from the edge and is `broad` metres wide. `put` turns metres across from the middle, metres up, and metres out from the wall into a place. `draw` gets each piece, with the way it faces. */
export const frameArch = ({ gap = 0, broad, out, put, draw }: { gap?: number; broad: number; out: number; put(across: number, up: number, out: number): Corner; draw(corners: readonly [Corner, Corner, Corner, Corner], facing: 'out' | 'in' | 'away'): void }) => {
  const outline = (grow: number): (readonly [number, number])[] => {
    const scale = 1 + grow / (STAIRS.wide / 2)
    const arc = VAULT.map(([across, up]) => [across * scale, SPRINGING + (up - SPRINGING) * scale] as const)
    return [[arc[0]![0], 0], ...arc, [arc.at(-1)![0], 0]]
  }
  const [inner, outer] = [outline(gap), outline(gap + broad)]
  for (let i = 0; i + 1 < inner.length; i++) {
    const [a, b, c, d] = [inner[i]!, inner[i + 1]!, outer[i + 1]!, outer[i]!]
    draw([put(...a, out), put(...b, out), put(...c, out), put(...d, out)], 'out')
    draw([put(...a, 0), put(...b, 0), put(...b, out), put(...a, out)], 'in')
    draw([put(...d, 0), put(...c, 0), put(...c, out), put(...d, out)], 'away')
  }
}
/** The two corners left over when an arched opening is cut from a square one. */
export const spandrels: readonly (readonly [Pair, Pair, Pair, Pair])[] = VAULT.slice(0, -1).map((a, i) => {
  const b = VAULT[i + 1]!
  return [a, b, [b[0], STAIRS.head], [a[0], STAIRS.head]] as const
})
type Pair = readonly [across: number, up: number]

/** Where a stairwell stands. Two scenes that share one each have it in their own place. `turn` is in degrees. */
export type Stairwell = { at: Metres; turn: number }

/** The stairwell that comes out at `at`, going up or down along `turn` from there. */
export const stairwellBelow = ([x, y, z]: Metres, turn: number): Stairwell => stairwellBy(UPPER, y - STAIRS.rise, [x, z], turn)
export const stairwellAbove = ([x, y, z]: Metres, turn: number): Stairwell => stairwellBy(LOWER, y + STAIRS.rise, [x, z], turn)
const stairwellBy = (flight: number, y: number, [x, z]: readonly [number, number], turn: number): Stairwell => {
  const out = new Vector3(flight, 0, STAIRS.run).applyAxisAngle(new Vector3(0, 1, 0), MathUtils.degToRad(turn))
  return { at: [x - out.x, y, z - out.z], turn }
}

/** The transform from a stairwell's coordinates to its scene's. */
export const frame = ({ at, turn }: Stairwell) => matrix({ at, turn: [0, turn, 0] })
/** Where a spot is, measured from a stairwell. */
export const inStairwell = (stairwell: Stairwell, { x, y, z }: { x: number; y: number; z: number }): Vector3 => new Vector3(x, y, z).applyMatrix4(frame(stairwell).invert())

/** The same spot in another scene's copy of the stairwell. */
export const carryOver = (shot: Shot, from: Stairwell, to: Stairwell): Shot => {
  const [x, y, z] = shot.feet
  return { ...shot, feet: inStairwell(from, { x, y, z }).applyMatrix4(frame(to)).toArray(), yaw: shot.yaw + to.turn - from.turn }
}

/** Whether someone has walked out of a scene by its stairwell. Both scenes have the whole stairwell. Going up, the scenes change at the landing. Going down, they change halfway down the lower flight, so turning back early changes nothing. */
export const hasLeft = (stairwell: Stairwell, goes: 'up' | 'down', feet: { x: number; y: number; z: number }): boolean => {
  const { x, y, z } = inStairwell(stairwell, feet)
  if (goes === 'down') return x > 0 && x < SIDE + 1 && z > 0 && z < STAIRS.run + 1 && y < -STAIRS.rise / 2
  return Math.hypot(x, z) < SIDE + 1 && Math.abs(y) < 1.2 && z < -0.25
}

/** Whether a spot is over the lower flight. Nothing outside the stairs can be seen from there. */
export const isOnLowerFlight = (stairwell: Stairwell, spot: { x: number; y: number; z: number }): boolean => {
  const { x, y, z } = inStairwell(stairwell, spot)
  return x > 0 && x < SIDE && z > 0 && z < STAIRS.run && y < STAIRS.head
}
/** Whether an eye can see the arch at the bottom. The wall between the flights hides it from parts of the landing. */
export const canSeeDown = (stairwell: Stairwell, eye: { x: number; y: number; z: number }): boolean => {
  if (isOnLowerFlight(stairwell, eye)) return true
  const { x, y, z } = inStairwell(stairwell, eye)
  if (z > 0 || Math.hypot(x, z) > SIDE || y < 0 || y > STAIRS.head) return false
  return x + (SIDE - x) * -z / (STAIRS.run - z) > STAIRS.wall / 2
}

const placeSolid = (at: Matrix4, { centre, size, turn = [0, 0, 0] }: Solid): Solid => {
  const turned = new Quaternion().setFromRotationMatrix(at).multiply(new Quaternion().setFromEuler(new Euler(...turn.map(MathUtils.degToRad) as [number, number, number])))
  const { x, y, z } = new Euler().setFromQuaternion(turned)
  return { centre: new Vector3(...centre).applyMatrix4(at).toArray(), size, turn: [x, y, z].map(MathUtils.radToDeg) as [number, number, number] }
}

/** How many flat walls stand in for the curved one around the landing. */
const BENDS = 10
const NOSE = 0.34
/** Everything in a stairwell that you can bump into. The sides end at the top of the upper flight. */
export const planStairwell = (stairwell: Stairwell): Solid[] => {
  const { wide, wall, run, rise } = STAIRS
  const slope = Math.atan(rise / run)
  const thick = 0.4
  const ramp = (x: number, down: 1 | -1): Solid => ({ centre: [x, -down * rise / 2 - thick / 2 / Math.cos(slope), run / 2], size: [wide, thick, Math.hypot(run, rise)], turn: [down * MathUtils.radToDeg(slope), 0, 0] })
  const upright = (x: number, z0: number, z1: number, thick: number): Solid => ({ centre: [x, 0, (z0 + z1) / 2], size: [thick, rise * 2, z1 - z0] })
  const solids: Solid[] = [
    { centre: [0, -0.5, -SIDE / 2], size: [SIDE * 2, 1, SIDE] }, ramp(LOWER, 1), ramp(UPPER, -1),
    upright(SIDE + 0.25, 0, run, 0.5), upright(-SIDE - 0.25, 0, run, 0.5), upright(0, 0, run, wall),
    // The rounded end of the wall between the flights. It is wider than it looks, to stop the camera clipping into it.
    ...[0, 45, 90, 135].map((turn): Solid => ({ centre: [0, 0, 0], size: [NOSE * 2, rise * 2, NOSE * 2 * Math.tan(Math.PI / 8)], turn: [0, turn, 0] })),
    ...Array.from({ length: BENDS }, (_, i): Solid => {
      const angle = Math.PI * (i + 0.5) / BENDS
      return { centre: [Math.cos(angle) * (SIDE + 0.25), 0, -Math.sin(angle) * (SIDE + 0.25)], size: [0.5, rise * 2, 2 * (SIDE + 0.5) * Math.tan(Math.PI / 2 / BENDS)], turn: [0, MathUtils.radToDeg(angle), 0] }
    }),
  ]
  return solids.map(solid => placeSolid(frame(stairwell), solid))
}
