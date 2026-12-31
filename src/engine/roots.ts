import { CatmullRomCurve3, CylinderGeometry, TubeGeometry, Vector3, type Material, type Object3D } from 'three'
import { Batch, dice } from './kit.ts'

type Dice = ReturnType<typeof dice>
const spread = (random: Dice): number[] => {
  const angles: number[] = []
  for (let angle = random.between(0, 30); angle < 350; angle += random.between(44, 66)) angles.push(angle * Math.PI / 180)
  return angles
}
/** Which ways the roots from `growRoots` go, in radians from x towards z. */
export const rootAngles = (seed: number): readonly number[] => spread(dice(seed))

/** A tree's flared foot and roots, in metres. `trunk` is the trunk's radius, `grain` is the height of one repeat of its bark, and `reach` is how far out the roots go. A `detail` below 1 uses fewer triangles. */
export const growRoots = ({ bark, trunk, grain, reach: furthest, seed, detail = 1 }: { bark: Material; trunk: number; grain: number; reach: number; seed: number; detail?: number }): Object3D => {
  const random = dice(seed)
  const angles = spread(random)
  const roots = new Batch()

  const [AROUND, RINGS, HEIGHT] = [Math.round(96 * detail), Math.round(20 * detail), 0.7]
  const skirt = new CylinderGeometry(1, 1, HEIGHT, AROUND, RINGS, true)
  const [position, uv] = [skirt.getAttribute('position'), skirt.getAttribute('uv')]
  for (let i = 0; i < position.count; i++) {
    const [angle, up] = [Math.atan2(position.getZ(i), position.getX(i)), position.getY(i) + HEIGHT / 2]
    const ridge = angles.reduce((sum, root) => sum + Math.exp(-(((Math.atan2(Math.sin(angle - root), Math.cos(angle - root))) / 0.3) ** 2)), 0)
    const fade = 1 - up / HEIGHT
    // The top dips inside the trunk, and the wobble makes the seam uneven.
    const lean = 1.03 - 0.16 * up / HEIGHT + 0.035 * Math.sin(angle * 9 + seed) + 0.03 * Math.sin(angle * 17)
    const out = trunk * (lean + 0.22 * Math.exp(-up / 0.2) * fade + 1.05 * ridge * Math.exp(-up / 0.15) * fade)
    position.setXYZ(i, Math.cos(angle) * out, up - 0.03, Math.sin(angle) * out)
    uv.setXY(i, uv.getX(i), up / grain)
  }
  skirt.computeVertexNormals()
  roots.add(bark, skirt, { at: [0, 0, 0] })

  for (const angle of angles) {
    const [reach, thick, sway] = [random.between(0.8, 0.98) * furthest, trunk * random.between(0.42, 0.6), random.between(-0.4, 0.4)]
    const path = new CatmullRomCurve3([0, 0.3, 0.55, 0.8, 1].map((along, i) => {
      const [out, turned] = [trunk * 0.9 + along * (reach - trunk * 0.9), angle + sway * along ** 2 + (i % 2 === 0 ? 0.06 : -0.06) * along]
      return new Vector3(Math.cos(turned) * out, [0.1, 0.03, -0.005, -0.02, -0.05][i]!, Math.sin(turned) * out)
    }))
    const [LENGTHS, SIDES] = [Math.round(24 * detail), Math.round(12 * detail)]
    const root = new TubeGeometry(path, LENGTHS, thick, SIDES)
    const [spots, bend] = [root.getAttribute('position'), root.getAttribute('uv')]
    for (let i = 0; i < spots.count; i++) {
      const along = Math.floor(i / (SIDES + 1)) / LENGTHS
      const middle = path.getPointAt(along)
      const knots = 1 + 0.12 * Math.sin(along * 19 + angle * 5)
      const point = new Vector3().fromBufferAttribute(spots, i).sub(middle).multiplyScalar((1 - 0.8 * along ** 0.8) * knots).add(middle)
      spots.setXYZ(i, ...point.toArray())
      // Swap the texture's axes so the bark runs along the root.
      bend.setXY(i, bend.getY(i) * 0.6, bend.getX(i) * reach / grain)
    }
    root.computeVertexNormals()
    roots.add(bark, root, { at: [0, 0, 0] })
  }
  return roots.build()
}
