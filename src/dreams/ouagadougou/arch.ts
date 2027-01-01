import { Color, ExtrudeGeometry, Group, MathUtils, Mesh, Shape, Vector2, Vector3, type Material } from 'three'
import { dice } from '../../engine/kit.ts'
import { growLeaves, type Tuft } from '../../engine/leaves.ts'
import { ARCH } from './valley.ts'

/** Upright at the foot and round at the top. */
const CURVE = 2.35
const inside = Array.from({ length: 97 }, (_, i) => {
  const angle = i / 96 * Math.PI
  const [x, y] = [Math.cos(angle), Math.sin(angle)]
  return new Vector2(Math.sign(x) * Math.abs(x) ** (2 / CURVE) * ARCH.across, y ** (2 / CURVE) * ARCH.high)
})

const LEAVES = ['#4f7a2a', '#5f8a30', '#3f6a2a', '#74963a', '#86a044'] as const

/** Ivy pours down both faces from the edge of the road. */
const planIvy = (): { clumps: Tuft[]; strands: Tuft[] } => {
  const random = dice(64)
  const [clumps, strands]: [Tuft[], Tuft[]] = [[], []]
  for (const face of [1, -1]) {
    const z = face * ARCH.thick / 2
    for (let x = -ARCH.wide + 60; x < ARCH.wide - 60; x += 1.7) {
      const wave = Math.sin(x * 0.026 + face) * 0.45 + Math.sin(x * 0.061 + 2) * 0.33 + Math.sin(x * 0.15) * 0.22
      const long = (9 + 128 * MathUtils.smoothstep(wave, -0.5, 0.95)) * random.between(0.35, 1.15) ** 1.6
      let drift = 0
      const grow = (into: Tuft[], down: number, size: number, hanging: { isHanging?: true }) => into.push({
        at: new Vector3(x + drift, ARCH.top - down, z + face * random.between(0.5, 3.6)), out: new Vector3(0, down < 5 ? 0.6 : 0.1, face), size, colour: new Color(random.pick(LEAVES)).multiplyScalar(random.between(0.65, 1.1)), ...hanging,
      })
      for (let down = 3; down < long * 0.62; down += random.between(3, 4.8)) {
        drift += random.between(-0.7, 0.7)
        grow(clumps, down, random.between(5, 9), {})
      }
      for (let down = Math.max(3.5, long * 0.15); down < long; down += random.between(9, 13)) grow(strands, down, random.between(14, 25), { isHanging: true })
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
  arch.position.set(ARCH.x, 0, ARCH.z)
  arch.rotation.y = MathUtils.degToRad(ARCH.turn)
  return arch
}
