import { Color, Float32BufferAttribute, Group, LatheGeometry, Mesh, Vector2, Vector3, type Material } from 'three'
import { dice } from '../../engine/kit.ts'
import type { Tuft } from '../../engine/leaves.ts'
import type { Metres } from '../../engine/dream.ts'

/** The pot's profile as [radius, height]. It goes up the outside, and then down the inside to the soil. */
const POT = [[0, 0], [0.27, 0], [0.28, 0.07], [0.22, 0.11], [0.21, 0.15], [0.3, 0.24], [0.38, 0.4], [0.42, 0.56], [0.43, 0.6], [0.49, 0.62], [0.5, 0.67], [0.48, 0.7], [0.42, 0.7], [0.4, 0.62], [0, 0.63]] as const
const TALL = 3.5
/** The tree's radius, from `t` = 0 at its foot to 1 at its tip. */
const girth = (t: number) => 0.46 * Math.min(1, t * 7 + 0.3) * (1 - t) ** 0.62

/** Clipped cypresses in stone pots. Their leaves come back separately, for the caller to grow. */
export const buildCypresses = (stone: Material, places: readonly Metres[]): { pots: Group; leaves: Tuft[] } => {
  const shape = new LatheGeometry(POT.map(([out, up]) => new Vector2(out, up)), 40)
  const [uv, position] = [shape.getAttribute('uv'), shape.getAttribute('position')]
  const colour: number[] = []
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, uv.getX(i) * 2.4, uv.getY(i) * 1.6)
    const isSoil = position.getY(i) === 0.63 || position.getY(i) === 0.62 && Math.hypot(position.getX(i), position.getZ(i)) < 0.41
    colour.push(...new Color(isSoil ? '#2c2018' : '#e2d6c2').toArray())
  }
  shape.setAttribute('color', new Float32BufferAttribute(colour, 3))
  const [pots, leaves, random] = [new Group(), [] as Tuft[], dice(62)]
  for (const [x, y, z] of places) {
    const pot = new Mesh(shape, stone)
    pot.position.set(x, y, z)
    pot.castShadow = pot.receiveShadow = true
    pots.add(pot)
    for (let i = 0; i < 1500; i++) {
      const [t, angle] = [random.roll() ** 1.25, random.between(0, Math.PI * 2)]
      const out = new Vector3(Math.cos(angle), 0, Math.sin(angle))
      // Soft ridges wind up the tree.
      const wide = girth(t) * random.between(0.62, 1) * (1 + 0.1 * Math.sin(angle * 5 + t * 9))
      const deep = 0.55 + 0.45 * wide / girth(t)
      leaves.push({ at: new Vector3(x, y + 0.66 + t * TALL, z).addScaledVector(out, wide), out: out.setY(0.9).normalize(), size: random.between(0.16, 0.3) * (1 - 0.35 * t), colour: new Color(random.pick(['#33532a', '#3e6130', '#2b4826', '#4c7036'])).multiplyScalar(deep * random.between(0.75, 1.15)) })
    }
  }
  return { pots, leaves }
}
