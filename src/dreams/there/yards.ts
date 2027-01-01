import { BufferAttribute, Color, DoubleSide, Group, InstancedMesh, LatheGeometry, Matrix4, Mesh, MeshStandardMaterial, PlaneGeometry, Quaternion, Vector2, Vector3, type Material, type MeshPhongMaterial, type Object3D } from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { arrive, material } from '../../engine/assets.ts'
import { block, dice, matrix, scatter, type Placement } from '../../engine/kit.ts'
import { rest } from '../../engine/pace.ts'
import { beds, forSidesSlowly, toBlock, TO_FENCE, type Bed, type Side, type Spot } from './block.ts'
import { PLANT, type Kit } from './brownstone.ts'
import { softenCrown } from './foliage.ts'

/** Evergreens, so they are still green in autumn. */
const BUSHES = [{ preset: 'Bush 1', seed: 8, tall: 32 }, { preset: 'Bush 3', seed: 10, tall: 25 }, { preset: 'Bush 3', seed: 12, tall: 25 }] as const
type Clipped = { along: number; up: number; out: number; cards: number }
const HEDGE: Clipped = { along: 1, up: 0.72, out: 0.62, cards: 520 }
/** What grows in a window box. */
const TUFT: Clipped = { along: PLANT * 1.1, up: 0.22, out: 0.2, cards: 46 }

type Bush = { kind: number; spot: Spot }
const planYard = ({ side, house, planted: [from, to] }: Bed): { hedges: Spot[]; bushes: Bush[] } => {
  const random = dice(house.seed)
  const wide = to - from
  const row = (every: number, out: () => number, scale: () => number, sway = 0): Spot[] => {
    const count = Math.max(1, Math.round(wide / every))
    return Array.from({ length: count }, (_, i) => ({ side, along: from + wide * (i + 0.5) / count + random.between(-sway, sway), out: out(), turn: random.between(-2, 2), scale: scale() }))
  }
  const hedges = house.yard === 'shrubs' ? [] : row(HEDGE.along * 0.95, () => TO_FENCE - 0.5, () => random.between(0.96, 1.06))
  const bushes = house.yard === 'hedge' ? [] : row(house.yard === 'both' ? 1.5 : 1.15, () => house.yard === 'both' ? random.between(0.6, 0.85) : random.between(0.75, 1.6), () => random.between(0.85, 1.45), 0.2)
  return { hedges, bushes: bushes.map(spot => ({ kind: random.pick([0, 1, 2]), spot: { ...spot, turn: random.between(0, 360) } })) }
}

/** Bushes a metre tall. */
const growBushes = async (): Promise<{ whole: Group; leafy: MeshStandardMaterial }[]> => {
  const { Tree } = await import('@dgreenheck/ez-tree')
  return Promise.all(BUSHES.map(async ({ preset, seed, tall }) => {
    await rest()
    const bush = new Tree()
    bush.loadPreset(preset)
    Object.assign(bush.options, { seed })
    const { branch, leaves } = bush.options
    Object.assign(branch.segments, { 0: 4, 1: 3, 2: 3, 3: 3 })
    Object.assign(branch.sections, { 0: 4, 1: 2, 2: 1, 3: 1 })
    Object.assign(leaves, { size: leaves.size * 1.35, count: Math.max(2, Math.ceil(leaves.count * 0.6)) })
    bush.generate()
    const [bark, leaf] = [bush.branchesMesh.material as MeshPhongMaterial, bush.leavesMesh.material as MeshPhongMaterial]
    await arrive(bark.map, leaf.map)
    const leafy = new MeshStandardMaterial({ map: leaf.map, alphaTest: 0.45, side: DoubleSide, roughness: 1, envMapIntensity: 0.6, vertexColors: true, color: leaf.color.clone().multiply(new Color('#b9c79a')) })
    bush.leavesMesh.material = leafy
    bush.branchesMesh.material = new MeshStandardMaterial({ map: bark.map, color: '#8d7c68', roughness: 1 })
    softenCrown(bush.leavesMesh.geometry, seed, 'evergreen')
    bush.scale.setScalar(1 / tall)
    bush.updateMatrixWorld(true)
    const whole = new Group()
    whole.add(bush)
    return { whole, leafy }
  }))
}

/** Cards of leaves all over a clipped plant. Each faces outwards, so that together they are lit like one soft block. */
const clothe = ({ along, up, out, cards: count }: Clipped, plants: readonly Placement[], leafy: Material, seed: number): Object3D => {
  const random = dice(seed)
  const places = plants.flatMap(plant => {
    const whole = matrix(plant)
    return Array.from({ length: count }, () => {
      const way = new Vector3(random.between(-1, 1), random.between(-0.5, 1), random.between(-1, 1))
      // Carries the direction out to the nearest face of the box.
      const reach = Math.min(along / 2 / Math.abs(way.x), up / 2 / Math.abs(way.y), out / 2 / Math.abs(way.z))
      const at = way.clone().multiplyScalar(reach * random.between(0.86, 1.03)).add(new Vector3(0, up / 2, 0))
      const size = random.between(0.13, 0.23)
      const facing = way.normalize().add(new Vector3(random.between(-0.6, 0.6), random.between(-0.3, 0.7), random.between(-0.6, 0.6))).normalize()
      const turn = new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), facing).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), random.between(0, 6.3)))
      return whole.clone().multiply(new Matrix4().compose(at, turn, new Vector3(size, size, size)))
    })
  })
  const card = new PlaneGeometry(1, 1)
  card.setAttribute('color', new BufferAttribute(new Float32Array(12).fill(1), 3))
  const cards = new InstancedMesh(card, leafy, places.length)
  places.forEach((place, i) => { cards.setMatrixAt(i, place); cards.setColorAt(i, new Color().setHSL(random.between(0.2, 0.29), 0.35, random.between(0.42, 0.72))) })
  cards.receiveShadow = true
  cards.computeBoundingSphere()
  return cards
}

/** The planted beds behind the fences, and the window boxes. `close` has one part for each side of the block. */
export const plantYards = async (kits: Record<Side, Kit>): Promise<{ whole: Object3D[]; close: Record<Side, Object3D[]> }> => {
  const [soil, bushes] = await Promise.all([material('rootySoil', { color: '#7d6c5c', roughness: 1 }), growBushes()])
  for (const { side, from, to } of beds) kits[side].solid.add(soil, block(to - from, 0.06, TO_FENCE - 0.35), toBlock({ side, along: (from + to) / 2, out: (TO_FENCE - 0.35) / 2 + 0.1, up: 0.03 }))
  const yards = beds.map(bed => ({ side: bed.side, ...planYard(bed) }))
  const core = new Mesh(new RoundedBoxGeometry(HEDGE.along * 0.86, HEDGE.up * 0.84, HEDGE.out * 0.82, 2, 0.09).translate(0, HEDGE.up / 2, 0), new MeshStandardMaterial({ color: '#18220f', roughness: 1 }))
  return {
    whole: [scatter(core, yards.flatMap(yard => yard.hedges).map(toBlock))],
    close: await forSidesSlowly(async side => {
      const mine = yards.filter(yard => yard.side === side)
      const hedges = clothe(HEDGE, mine.flatMap(yard => yard.hedges).map(toBlock), bushes[0]!.leafy, 40 + side)
      await rest()
      return [
        hedges, clothe(TUFT, kits[side].planters, bushes[0]!.leafy, 50 + side),
        ...bushes.flatMap(({ whole }, kind) => {
          const spots = mine.flatMap(yard => yard.bushes).filter(bush => bush.kind === kind)
          return spots.length === 0 ? [] : [scatter(whole, spots.map(({ spot }) => toBlock(spot)))]
        }),
      ]
    }),
  }
}

/** A street bin with a black bag folded over its rim. */
export const fillBin = (bin: Object3D): Object3D => {
  bin.traverse(part => {
    if (!(part instanceof Mesh) || !(part.material instanceof MeshStandardMaterial)) return
    part.material = Object.assign(part.material.clone(), { transparent: false, alphaTest: 0.5, depthWrite: true, side: DoubleSide })
  })
  const profile = [[0.318, 0.8], [0.33, 0.9], [0.326, 0.955], [0.3, 0.965], [0.28, 0.93], [0.265, 0.82], [0.19, 0.76], [0.09, 0.79], [0, 0.75]] as const
  const bag = new LatheGeometry(profile.map(([r, y]) => new Vector2(r, y)), 48)
  const position = bag.getAttribute('position')
  for (let i = 0; i < position.count; i++) {
    const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)]
    const angle = Math.atan2(z, x)
    const pucker = 1 + 0.018 * Math.sin(angle * 13) + 0.012 * Math.sin(angle * 29 + y * 20)
    position.setXYZ(i, x * pucker, y + 0.013 * Math.sin(angle * 7 + Math.hypot(x, z) * 25), z * pucker)
  }
  bag.computeVertexNormals()
  bin.add(new Mesh(bag, new MeshStandardMaterial({ color: '#15161a', roughness: 0.32, side: DoubleSide })))
  return bin
}
