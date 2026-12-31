import {
  Box3, BufferAttribute, CanvasTexture, Color, DoubleSide, Euler, Group, InstancedMesh, Matrix4, MeshStandardMaterial, PlaneGeometry, Quaternion, SRGBColorSpace, Vector3,
  type BufferGeometry, type Material, type MeshPhongMaterial, type Object3D, type Texture,
} from 'three'
import { material, use } from '../../engine/assets.ts'
import { block, dice, scatter, within } from '../../engine/kit.ts'
import { growRoots } from '../../engine/roots.ts'
import { BLOCK, kerbs, KERB_HEIGHT, PIT, SIDES, toBlock, TO_FENCE, TO_KERB, type Spot } from './block.ts'
import type { Kit } from './brownstone.ts'
import { heave, liftAt } from './paving.ts'

const TREE = { size: 0.2, reach: 0.8 }
const SEEDS = [3, 8, 21] as const
const seedOf = (tree: number) => SEEDS[tree % SEEDS.length]!
const TURNED = ['#ffc21f', '#ffb00f', '#f7a010', '#ffd02e', '#ec7d10', '#d95a10', '#c9ae24'] as const

/** The library's textures arrive after its trees do. */
const arrive = async (...textures: (Texture | null)[]) => {
  while (textures.some(texture => texture && !texture.image)) await new Promise(resolve => setTimeout(resolve, 20))
}

/** The same leaves without their green, ready to be coloured. */
const bleach = (leaves: Texture): Texture => {
  const { width, height } = leaves.image as HTMLImageElement
  const canvas = Object.assign(document.createElement('canvas'), { width, height })
  const context = canvas.getContext('2d')!
  context.filter = 'grayscale(1) brightness(1.9)'
  context.drawImage(leaves.image as HTMLImageElement, 0, 0)
  const bleached = new CanvasTexture(canvas)
  bleached.colorSpace = SRGBColorSpace
  bleached.anisotropy = 4
  return bleached
}

/** Shades the leaves as one round crown, and varies their colour. Leaves that each face their own way look like confetti. */
const softenCrown = (leaves: BufferGeometry, seed: number) => {
  const random = dice(seed)
  const [position, normal] = [leaves.getAttribute('position'), leaves.getAttribute('normal')]
  const middle = new Box3().setFromBufferAttribute(position as BufferAttribute).getCenter(new Vector3())
  const colours = new Float32Array(position.count * 3)
  const shade = new Color()
  for (let i = 0; i < position.count; i++) {
    normal.setXYZ(i, ...new Vector3().fromBufferAttribute(position, i).sub(middle).normalize().add(new Vector3(0, 0.4, 0)).normalize().toArray())
    if (i % 8 === 0) shade.setRGB(random.between(0.75, 1.05), random.between(0.62, 1.1), random.between(0.5, 1))
    shade.toArray(colours, i * 3)
  }
  leaves.setAttribute('color', new BufferAttribute(colours, 3))
}

/** `near` trees have every twig, and `far` ones are the same trees with fewer, bigger leaves. */
type Foliage = { near: Object3D[]; far: Object3D[]; litter: Object3D; drift: { leaves: Object3D; update(seconds: number, around: Vector3): void } }

/** Street trees in autumn, the paving they have lifted, and the leaves they have dropped. */
export const plantTrees = async ({ solid, fine }: Kit, flags: Material): Promise<Foliage> => {
  const [{ Tree }, soil] = await Promise.all([import('@dgreenheck/ez-tree'), material('rootySoil', { color: '#8d7c6b', roughness: 1 })])
  use('ezTree')
  let leafy: MeshStandardMaterial | undefined
  let barky: MeshStandardMaterial | undefined
  const grow = async (seed: number, isNear: boolean): Promise<Object3D> => {
    const tree = new Tree()
    tree.loadPreset('Ash Medium')
    const { branch, leaves } = tree.options
    Object.assign(tree.options, { seed })
    Object.assign(branch.radius, { 0: 1 })
    Object.assign(branch.start, { 1: 0.36 })
    Object.assign(branch.sections, isNear ? { 0: 8, 1: 5, 2: 3, 3: 1 } : { 0: 4, 1: 3, 2: 1, 3: 1 })
    Object.assign(branch.segments, isNear ? { 0: 9, 1: 5, 2: 3, 3: 3 } : { 0: 5, 1: 3, 2: 3, 3: 3 })
    Object.assign(leaves, isNear ? { count: 7, size: 4 } : { count: 2, size: 7 })
    tree.generate()
    // The library's own materials ignore light from the sky, and can't be used on many trees at once.
    const [bark, leaf] = [tree.branchesMesh.material as MeshPhongMaterial, tree.leavesMesh.material as MeshPhongMaterial]
    if (!leafy || !barky) {
      await arrive(bark.map, bark.normalMap, leaf.map)
      const map = bleach(leaf.map!)
      barky = new MeshStandardMaterial({ map: bark.map, normalMap: bark.normalMap, color: '#b9a893', roughness: 1 })
      // The glow stands in for sunlight coming through the leaves.
      leafy = new MeshStandardMaterial({ map, alphaTest: 0.45, side: DoubleSide, roughness: 1, envMapIntensity: 0.6, vertexColors: true, emissive: '#a84f08', emissiveMap: map, emissiveIntensity: 0.35 })
    }
    tree.branchesMesh.material = barky
    tree.leavesMesh.material = leafy
    softenCrown(tree.leavesMesh.geometry, seed)
    tree.scale.setScalar(TREE.size)
    tree.updateMatrixWorld(true)
    const whole = new Group()
    whole.add(tree)
    if (isNear) whole.add(growRoots({ bark: barky, trunk: branch.radius[0] * TREE.size, grain: branch.length[0] / branch.sections[0] * TREE.size, reach: TREE.reach, seed, detail: 0.6 }))
    return whole
  }

  const spots = kerbs.flatMap(({ trees }) => trees)
  spots.forEach((spot, i) => {
    const row = toBlock({ side: spot.side, along: spot.along, out: 0 })
    const [near, far] = [PIT.from, TO_KERB - PIT.kerb]
    solid.add(soil, block(PIT.along, 0.02, far - near), within(row, { at: [0, -0.004, (near + far) / 2] }))
    for (const square of heave(spot, seedOf(i))) fine.add(flags, square, { at: [0, 0, 0] })
  })

  const paint = (copies: InstancedMesh, seed: number) => {
    const random = dice(seed)
    for (let i = 0; i < copies.count; i++) copies.setColorAt(i, new Color(random.pick(TURNED)))
  }
  const plant = async (isNear: boolean) => {
    const rows: Object3D[] = []
    for (const [i, seed] of SEEDS.entries()) {
      const row = scatter(await grow(seed, isNear), spots.filter((_, n) => n % SEEDS.length === i).map(toBlock))
      // A tree has to be the same colour near and far.
      row.traverse(part => { if (part instanceof InstancedMesh && part.material === leafy) paint(part, seed) })
      rows.push(row)
    }
    return rows
  }
  const [near, far] = [await plant(true), await plant(false)]

  const random = dice(77)
  const fallen = SIDES.flatMap(side => Array.from({ length: 420 }, (): Spot => {
    const isInGutter = random.chance(0.6)
    const out = isInGutter ? TO_KERB + 0.12 + random.roll() ** 2 * 0.9 : random.between(TO_FENCE - 1.8, TO_KERB)
    const along = random.between(-BLOCK / 2 - 5, BLOCK / 2 + 5)
    const ground = isInGutter ? -KERB_HEIGHT : Math.max(0, ...kerbs[side]!.trees.map((tree, i) => liftAt(tree, seedOf(side * kerbs[0]!.trees.length + i), along, out)))
    return { side, along, out, up: ground + 0.014, turn: random.between(0, 360), scale: random.between(0.16, 0.38) }
  }))
  const flat = new PlaneGeometry(1, 1)
  flat.setAttribute('color', new BufferAttribute(new Float32Array(12).fill(0.8), 3))
  const litter = new InstancedMesh(flat.clone().rotateX(-Math.PI / 2), leafy!, fallen.length)
  fallen.forEach((leaf, i) => {
    const { at, turn, scale = 1 } = toBlock(leaf)
    litter.setMatrixAt(i, new Matrix4().compose(new Vector3(...at), new Quaternion().setFromEuler(new Euler(random.between(-0.12, 0.12), turn![1] * Math.PI / 180, random.between(-0.12, 0.12))), new Vector3(scale, scale, scale)))
  })
  paint(litter, 78)
  litter.receiveShadow = true
  litter.computeBoundingSphere()
  return { near, far, litter, drift: letFall(flat, leafy!, leaves => paint(leaves, 79)) }
}

const AIR = { count: 46, wide: 26, tall: 8.5 }
/** A few leaves in the air around the player, always on their way down. */
const letFall = (leaf: BufferGeometry, leafy: Material, paint: (copies: InstancedMesh) => void): Foliage['drift'] => {
  const random = dice(5)
  const leaves = new InstancedMesh(leaf, leafy, AIR.count)
  const falling = Array.from({ length: AIR.count }, () => ({
    at: new Vector3(random.between(0, AIR.wide), random.between(0, AIR.tall), random.between(0, AIR.wide)), speed: random.between(0.5, 0.95), phase: random.between(0, 6), size: random.between(0.08, 0.14),
  }))
  paint(leaves)
  leaves.frustumCulled = false
  let clock = 0
  // Leaves that drift out of the box around the player come back in on the other side.
  const near = (n: number, middle: number) => middle + ((n - middle) % AIR.wide + AIR.wide * 1.5) % AIR.wide - AIR.wide / 2
  return {
    leaves,
    update(seconds, around) {
      clock += seconds
      falling.forEach(({ at, speed, phase, size }, i) => {
        at.y -= speed * seconds
        at.x += (0.35 + Math.sin(clock * 1.3 + phase) * 0.5) * seconds
        at.z += Math.cos(clock * 1.1 + phase) * 0.4 * seconds
        if (at.y < -KERB_HEIGHT) at.y += AIR.tall
        const spin = clock * (1 + speed) + phase
        leaves.setMatrixAt(i, new Matrix4().compose(new Vector3(near(at.x, around.x), at.y, near(at.z, around.z)), new Quaternion().setFromEuler(new Euler(Math.sin(spin) * 1.1 - 1.2, spin * 0.7, Math.cos(spin * 1.3))), new Vector3(size, size, size)))
      })
      leaves.instanceMatrix.needsUpdate = true
    },
  }
}
