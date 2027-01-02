import { Color, Vector3, type Material } from 'three'
import type { Painted } from '../../engine/painted.ts'
import { LOWER, STAIRS } from './stairwell.ts'

type Knot = { at: Vector3; radius: number }
const AROUND = 10
const BRONZE = new Color('#75603f')

const bar = (painted: Painted, surface: Material, knots: readonly Knot[]) => {
  const points = knots.map(({ at }) => at)
  let aside = new Vector3()
  const rings = knots.map(({ at, radius }, i) => {
    const along = points[Math.min(i + 1, points.length - 1)]!.clone().sub(points[Math.max(0, i - 1)]!).normalize()
    // Carried from ring to ring, so that the bar doesn't twist.
    if (i === 0) aside = new Vector3(0, 1, 0).cross(along)
    if (i === 0 && aside.lengthSq() < 0.01) aside.set(1, 0, 0)
    aside.addScaledVector(along, -aside.dot(along)).normalize()
    const up = along.clone().cross(aside)
    return Array.from({ length: AROUND + 1 }, (_, k) => {
      const angle = k / AROUND * Math.PI * 2
      const out = aside.clone().multiplyScalar(Math.cos(angle)).addScaledVector(up, Math.sin(angle))
      return { at: at.clone().addScaledVector(out, radius), out }
    })
  })
  for (const [i, ring] of rings.slice(0, -1).entries()) for (let k = 0; k < AROUND; k++) {
    const corners = [ring[k]!, ring[k + 1]!, rings[i + 1]![k + 1]!, rings[i + 1]![k]!] as const
    const out = corners.reduce((sum, corner) => sum.add(corner.out), new Vector3()).normalize()
    // The top is worn bright by hands.
    const tint = BRONZE.clone().multiplyScalar(0.8 + 1.5 * Math.max(0, out.y) ** 5)
    const triples = corners.map(({ at, out }) => [at.toArray(), out.toArray()] as const)
    painted.sheet(surface, tint, [triples[0]![0], triples[1]![0], triples[2]![0], triples[3]![0]], out.toArray(), 1, [triples[0]![1], triples[1]![1], triples[2]![1], triples[3]![1]])
  }
}

const [RADIUS, HEIGHT, FROM_WALL] = [0.023, 0.92, 0.085] as const
const SLOPE = STAIRS.rise / STAIRS.run
const STEP = 0.2
/** Handrails along both walls, unbroken from the bottom of the stairs to the top. Set `isOpen` as for `buildStairwell`. */
export const addHandrails = (painted: Painted, surface: Material, isOpen: boolean) => {
  for (const side of [1, -1] as const) {
    const out = LOWER + side * (STAIRS.wide / 2 - FROM_WALL)
    const around = Math.PI * out
    /** Where the rail is, `along` metres from the start of the landing. The lower flight is negative. `wall` points at the wall. */
    const spot = (along: number): { at: Vector3; wall: Vector3 } => {
      const [down, up] = [-along, along - around]
      // Eases into each slope.
      const climb = (way: number) => SLOPE * (way + Math.sqrt(way * way + 0.03)) / 2
      const y = HEIGHT - climb(down) + climb(up)
      if (along <= 0) return { at: new Vector3(out, y, down), wall: new Vector3(side, 0, 0) }
      if (up >= 0) return { at: new Vector3(-out, y, up), wall: new Vector3(-side, 0, 0) }
      const angle = along / out
      return { at: new Vector3(Math.cos(angle) * out, y, -Math.sin(angle) * out), wall: new Vector3(Math.cos(angle) * side, 0, -Math.sin(angle) * side) }
    }
    const [from, to] = [0.25 - STAIRS.run, around + STAIRS.run - (isOpen ? 0.38 : 0.25)]
    const count = Math.ceil((to - from) / (side > 0 ? STEP : STEP / 2))
    const turnIn = (end: number, way: 1 | -1, reach: number) => [0.02, 0.35, 0.75, 1].map((t): Knot => {
      const { at, wall } = spot(end + way * 0.07 * Math.sin(t * Math.PI / 2))
      return { at: at.addScaledVector(wall, reach * (1 - Math.cos(t * Math.PI / 2))), radius: RADIUS }
    })
    bar(painted, surface, [
      ...turnIn(from, -1, FROM_WALL).toReversed(),
      ...Array.from({ length: count + 1 }, (_, i): Knot => ({ at: spot(from + (to - from) * i / count).at, radius: RADIUS })),
      ...turnIn(to, 1, isOpen ? 0.16 : FROM_WALL),
    ])
    const landing = side > 0 ? [0.14, 0.38, 0.62, 0.86] : [0.5]
    const flight = [0.5, 1.7, 2.9, 4.1, 5.3]
    for (const along of [...flight.map(z => -z), ...landing.map(t => t * around), ...flight.slice(0, isOpen ? 4 : 5).map(z => around + z)]) {
      const { at, wall } = spot(along)
      const foot = at.clone().addScaledVector(wall, FROM_WALL).setY(at.y - 0.08)
      bar(painted, surface, [[0, 0.034], [0.01, 0.034], [0.013, 0.026], [0.013, 0.001]].map(([off, radius]) => ({ at: foot.clone().addScaledVector(wall, -off!), radius: radius! })))
      bar(painted, surface, [[0.01, 0], [0.05, 0.004], [0.075, 0.02], [FROM_WALL, 0.045], [FROM_WALL, 0.07]].map(([off, up]) => ({ at: foot.clone().addScaledVector(wall, -off!).add(new Vector3(0, up, 0)), radius: 0.009 })))
    }
  }
}
