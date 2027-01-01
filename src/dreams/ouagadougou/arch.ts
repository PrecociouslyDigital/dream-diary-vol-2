import { Color, ExtrudeGeometry, Group, MathUtils, Mesh, Shape, Vector2, Vector3, type Material } from 'three'
import { dice } from '../../engine/kit.ts'
import { growLeaves, type Tuft } from '../../engine/leaves.ts'
import { ARCH as BUILT } from './valley.ts'

/** The arch before it is made bigger. */
const ARCH = { thick: BUILT.thick / BUILT.size, across: BUILT.across / BUILT.size, high: BUILT.high / BUILT.size, top: BUILT.top / BUILT.size, wide: BUILT.wide / BUILT.size }

/** Upright at the foot and round at the top. */
const CURVE = 2.35
const inside = Array.from({ length: 97 }, (_, i) => {
  const angle = i / 96 * Math.PI
  const [x, y] = [Math.cos(angle), Math.sin(angle)]
  return new Vector2(Math.sign(x) * Math.abs(x) ** (2 / CURVE) * ARCH.across, y ** (2 / CURVE) * ARCH.high)
})

/** How high the opening reaches at `x`, or 0 beside it. */
const openingAt = (x: number) => Math.abs(x) >= ARCH.across ? 0 : ARCH.high * (1 - Math.abs(x / ARCH.across) ** CURVE) ** (1 / CURVE)

const LEAVES = ['#4f7a2a', '#5f8a30', '#3f6a2a', '#74963a', '#86a044'] as const

/** Ivy pours down both faces from the edge of the road. It hangs longest down the sides of the opening, and never into empty air. */
const planIvy = (): { clumps: Tuft[]; strands: Tuft[] } => {
  const random = dice(64)
  const [clumps, strands]: [Tuft[], Tuft[]] = [[], []]
  for (const face of [1, -1]) {
    const z = face * ARCH.thick / 2
    for (let x = -ARCH.wide + 60; x < ARCH.wide - 60; x += 1.7) {
      const wave = Math.sin(x * 0.026 + face) * 0.45 + Math.sin(x * 0.061 + 2) * 0.33 + Math.sin(x * 0.15) * 0.22
      const beside = MathUtils.smoothstep(Math.abs(x), ARCH.across * 0.55, ARCH.across * 1.12)
      const wanted = (9 + MathUtils.lerp(95, 400, beside) * MathUtils.smoothstep(wave, -0.6, 0.95)) * random.between(0.35, 1.15) ** 1.6
      const long = Math.min(wanted, ARCH.top - 6 - Math.max(...[-9, 0, 9].map(by => openingAt(x + by))))
      let drift = 0
      const grow = (into: Tuft[], down: number, size: number, hanging: { isHanging?: true }) => into.push({
        at: new Vector3(x + drift, ARCH.top - down, z + face * random.between(1.5, 6)), out: new Vector3(0, down < 5 ? 0.6 : 0.1, face), size, colour: new Color(random.pick(LEAVES)).multiplyScalar(random.between(0.65, 1.1)), ...hanging,
      })
      for (let down = 3; down < Math.min(long * 0.7, long - 7); down += random.between(3, 4.8)) {
        drift += random.between(-0.7, 0.7)
        grow(clumps, down, random.between(5, 9), {})
      }
      for (let down = 3.5; down < long - 6; down += random.between(9, 13)) grow(strands, down, Math.min(random.between(14, 25), long - down), { isHanging: true })
    }
  }
  return { clumps, strands }
}

/** One mass of concrete that fills the valley from side to side, with the river running through it. */
export const buildArch = (concrete: Material, { canopy, trailing }: { canopy: Material; trailing: Material }): Group => {
  const { wide, top, across, thick } = ARCH
  const shape = new Shape([[across, -12], [wide, -12], [wide, top], [-wide, top], [-wide, -12], [-across, -12]].map(([x, y]) => new Vector2(x, y)).concat(inside.toReversed()))
  const body = new Mesh(new ExtrudeGeometry(shape, { depth: thick, bevelEnabled: false }).translate(0, 0, -thick / 2), concrete)
  const { clumps, strands } = planIvy()
  const arch = new Group().add(body, new Mesh(growLeaves(clumps, 3), canopy), new Mesh(growLeaves(strands, 4), trailing))
  for (const part of arch.children) part.castShadow = part.receiveShadow = true
  arch.position.set(BUILT.x, 0, BUILT.z)
  arch.rotation.y = MathUtils.degToRad(BUILT.turn)
  arch.scale.setScalar(BUILT.size)
  return arch
}
