import {
  Box3, BufferAttribute, CanvasTexture, Color, DoubleSide, Euler, Group, InstancedMesh, MathUtils, Matrix4, MeshStandardMaterial, PlaneGeometry, Quaternion, SRGBColorSpace, Vector3,
  type BufferGeometry, type Material, type MeshPhongMaterial, type Object3D, type Texture,
} from 'three'
import { material, use } from '../../engine/assets.ts'
import { block, dice, scatter } from '../../engine/kit.ts'
import { rest } from '../../engine/pace.ts'
import { growRoots } from '../../engine/roots.ts'
import { forSidesSlowly, kerbs, KERB_HEIGHT, PIT, SIDES, SQUARE, toBlock, type Side } from './block.ts'
import { coloured, type Kit } from './brownstone.ts'
import { planLeaves, stir, type Loose } from './leaves.ts'
import { heave, lifter, mound } from './paving.ts'

const TREE = { size: 0.2, reach: 0.8 }
const SEEDS = [3, 8, 21] as const
const seedOf = (tree: number) => SEEDS[tree % SEEDS.length]!
/** Autumn colours, from leaves that have not turned yet to ones about to fall. */
const TURNING = ['#7f9a2c', '#97a42c', '#c4ae28', '#f2b81e', '#f7a010', '#ee8812', '#e06c0e'] as const
/** How far each kind of tree has turned, from 0 to 1. */
const AGES = [0.42, 0.62, 0.78] as const
/** Whole trees differ a little from others of their kind. */
const TINTS = ['#ffffff', '#fff3df', '#ffe9d6', '#f6ffe6'] as const
const FALLEN = ['#f2b81e', '#f7a010', '#ee8812', '#e06c0e', '#c47a22'] as const

/** Waits for textures to load. The library's trees are ready before their textures are. */
export const arrive = async (...textures: (Texture | null)[]) => {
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
export const softenCrown = (leaves: BufferGeometry, seed: number, colouring: 'evergreen' | { turned: number }) => {
  const random = dice(seed)
  const [position, normal] = [leaves.getAttribute('position'), leaves.getAttribute('normal')]
  const box = new Box3().setFromBufferAttribute(position as BufferAttribute)
  const middle = box.getCenter(new Vector3())
  const colours = new Float32Array(position.count * 3)
  const shade = new Color()
  for (let i = 0; i < position.count; i++) {
    normal.setXYZ(i, ...new Vector3().fromBufferAttribute(position, i).sub(middle).normalize().add(new Vector3(0, 0.4, 0)).normalize().toArray())
    if (i % 8 === 0 && colouring === 'evergreen') shade.setRGB(random.between(0.75, 1.05), random.between(0.62, 1.1), random.between(0.5, 1))
    if (i % 8 === 0 && colouring !== 'evergreen') {
      const [x, y, z] = [position.getX(i) - middle.x, position.getY(i) - middle.y, position.getZ(i) - middle.z].map(n => n / (box.max.y - box.min.y) * 9) as [number, number, number]
      // Leaves on one branch turn together, and the top of the tree is the last to turn.
      const branch = Math.sin(x * 1.3 + seed) * Math.sin(y * 1.7 + seed * 2) * Math.sin(z * 1.5 + seed * 3)
      const turned = MathUtils.clamp(colouring.turned - y * 0.035 + branch * 0.45 + random.between(-0.2, 0.2), 0, 0.999)
      shade.set(TURNING[Math.floor(turned * TURNING.length)]!).multiplyScalar(random.between(0.6, 0.9))
    }
    shade.toArray(colours, i * 3)
  }
  leaves.setAttribute('color', new BufferAttribute(colours, 3))
}

/** The lighter trees for a distance are not listed here. They go straight into the batches. */
type Foliage = { near: Record<Side, Object3D[]>; leaves: Record<Side, Fallen>; drift: { leaves: Object3D; update(seconds: number, around: Vector3): void } }
/** The leaves on the ground along one side of the block. `stir` returns how many were kicked. */
export type Fallen = { mesh: InstancedMesh; stir(feet: { along: number; out: number; up: number }, stride: { along: number; out: number }, seconds: number): number }

/** One leaf in this many is kept on a distant tree, and made bigger. */
const THINNED = 4
/** Twigs thinner than this are dropped from a distant tree, in the tree's own units. */
const TWIG = 0.42

/** A lighter copy of a tree for distance, which keeps the shape of the whole one. */
const thin = (leaves: BufferGeometry, bark: BufferGeometry) => {
  const [position, few] = [leaves.getAttribute('position'), [] as number[]]
  const sparse = leaves.clone()
  const [moved, index] = [sparse.getAttribute('position'), leaves.index!]
  const CORNERS = 8
  for (let leaf = 0; leaf * CORNERS < position.count; leaf += THINNED) {
    const corners = Array.from({ length: CORNERS }, (_, i) => leaf * CORNERS + i)
    const middle = corners.reduce((sum, i) => sum.add(new Vector3().fromBufferAttribute(position, i)), new Vector3()).divideScalar(CORNERS)
    for (const i of corners) moved.setXYZ(i, ...new Vector3().fromBufferAttribute(position, i).sub(middle).multiplyScalar(Math.sqrt(THINNED) * 0.92).add(middle).toArray())
    for (let i = 0; i < 12; i++) few.push(index.getX(leaf * 12 + i))
  }
  const [wood, kept] = [bark.getAttribute('position'), [] as number[]]
  for (let i = 0; i < bark.index!.count; i += 3) {
    const [a, b, c] = [0, 1, 2].map(n => new Vector3().fromBufferAttribute(wood, bark.index!.getX(i + n))) as [Vector3, Vector3, Vector3]
    if (Math.min(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)) > TWIG) kept.push(...[0, 1, 2].map(n => bark.index!.getX(i + n)))
  }
  return { leaves: sparse.setIndex(few), bark: bark.clone().setIndex(kept) }
}

/** Street trees in autumn, the paving they have lifted, and the leaves they have dropped. `kits` has one for each side of the block. */
export const plantTrees = async (kits: Record<Side, Kit>, paving: Material): Promise<Foliage> => {
  const [{ Tree }, soil] = await Promise.all([import('@dgreenheck/ez-tree'), material('rootySoil', { color: '#8d7c6b', roughness: 1 })])
  use('ezTree')
  let leafy: MeshStandardMaterial | undefined
  let barky: MeshStandardMaterial | undefined
  const kinds: { whole: Group; far: ReturnType<typeof thin> }[] = []
  for (const [kind, seed] of SEEDS.entries()) {
    const tree = new Tree()
    tree.loadPreset('Ash Medium')
    const { branch, leaves } = tree.options
    Object.assign(tree.options, { seed })
    Object.assign(branch.radius, { 0: 1 })
    Object.assign(branch.start, { 1: 0.36 })
    Object.assign(branch.sections, { 0: 8, 1: 5, 2: 3, 3: 1 })
    Object.assign(branch.segments, { 0: 9, 1: 5, 2: 3, 3: 3 })
    Object.assign(leaves, { count: 8, size: 3.9 })
    tree.generate()
    // The library's own materials ignore light from the sky, and can't be used on many trees at once.
    const [bark, leaf] = [tree.branchesMesh.material as MeshPhongMaterial, tree.leavesMesh.material as MeshPhongMaterial]
    if (!leafy || !barky) {
      await arrive(bark.map, bark.normalMap, leaf.map)
      const map = bleach(leaf.map!)
      barky = new MeshStandardMaterial({ map: bark.map, normalMap: bark.normalMap, color: '#b9a893', roughness: 1 })
      // The glow stands in for sunlight coming through the leaves.
      leafy = new MeshStandardMaterial({ map, alphaTest: 0.45, side: DoubleSide, roughness: 1, envMapIntensity: 0.6, vertexColors: true, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.3 })
      leafy.onBeforeCompile = shader => { shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= vColor.rgb;') }
    }
    await rest()
    tree.branchesMesh.material = barky
    tree.leavesMesh.material = leafy
    softenCrown(tree.leavesMesh.geometry, seed, { turned: AGES[kind]! })
    const far = thin(tree.leavesMesh.geometry, tree.branchesMesh.geometry)
    tree.scale.setScalar(TREE.size)
    tree.updateMatrixWorld(true)
    const whole = new Group()
    whole.add(tree, growRoots({ bark: barky, trunk: branch.radius[0] * TREE.size, grain: branch.length[0] / branch.sections[0] * TREE.size, reach: TREE.reach, seed, detail: 0.6 }))
    kinds.push({ whole, far })
    await rest()
  }

  const random = dice(77)
  const seeds = kerbs.map(({ trees }, side) => trees.map((_, i) => side * trees.length + i))
  const lifts = SIDES.map(side => {
    const lifters = kerbs[side]!.trees.map((tree, i) => lifter(tree, seedOf(seeds[side]![i]!)))
    return (along: number, out: number) => lifters.reduce((most, lift) => Math.max(most, lift(along, out)), 0)
  })
  const near = await forSidesSlowly(side => {
    const { solid, fine, distant } = kits[side]
    const trees = kerbs[side]!.trees.map((spot, i) => ({ spot, kind: seeds[side]![i]! % SEEDS.length, colour: new Color(random.pick(TINTS)) }))
    for (const { spot, kind, colour } of trees) {
      const row = toBlock({ side, along: spot.along, out: (PIT.from + PIT.to) / 2, up: -0.004 })
      solid.add(soil, block(SQUARE.along, 0.02, PIT.to - PIT.from), row)
      fine.add(soil, mound(spot, SEEDS[kind]!), { at: [0, 0, 0] })
      for (const slab of heave(spot, SEEDS[kind]!)) fine.add(paving, coloured(slab, '#f4f4f4'), { at: [0, 0, 0] })
      const { leaves, bark } = kinds[kind]!.far
      const painted = leaves.clone()
      const colours = painted.getAttribute('color').clone()
      for (let i = 0; i < colours.count; i++) colours.setXYZ(i, colours.getX(i) * colour.r, colours.getY(i) * colour.g, colours.getZ(i) * colour.b)
      const place = { ...toBlock(spot), scale: (spot.scale ?? 1) * TREE.size }
      distant.add(leafy!, painted.setAttribute('color', colours), place)
      distant.add(barky!, bark, place)
    }
    return SEEDS.flatMap((_, kind) => {
      const mine = trees.filter(tree => tree.kind === kind)
      if (mine.length === 0) return []
      const copies = scatter(kinds[kind]!.whole, mine.map(({ spot }) => toBlock(spot)))
      copies.traverse(part => { if (part instanceof InstancedMesh && part.material === leafy) mine.forEach(({ colour }, i) => part.setColorAt(i, colour)) })
      return [copies]
    })
  })

  const flat = new PlaneGeometry(1, 1)
  flat.setAttribute('color', new BufferAttribute(new Float32Array(12).fill(0.8), 3))
  const lying = flat.clone().rotateX(-Math.PI / 2)
  const leaves = await forSidesSlowly((side): Fallen => {
    const loose = planLeaves(side, lifts[side]!).map((leaf): Loose => ({ leaf, motion: undefined }))
    const mesh = new InstancedMesh(lying, leafy!, loose.length)
    const place = (i: number) => {
      const { along, out, up, spin, pitch, roll, size } = loose[i]!.leaf
      const { at } = toBlock({ side, along, out, up })
      mesh.setMatrixAt(i, new Matrix4().compose(new Vector3(...at), new Quaternion().setFromEuler(new Euler(pitch, spin, roll)), new Vector3(size, size, size)))
    }
    loose.forEach((_, i) => { place(i); mesh.setColorAt(i, new Color(random.pick(FALLEN)).multiplyScalar(random.between(0.55, 1))) })
    mesh.receiveShadow = true
    mesh.computeBoundingSphere()
    return {
      mesh,
      stir(feet, stride, seconds) {
        const { moved, kicked } = stir(side, loose, feet, stride, seconds, lifts[side]!, Math.random)
        moved.forEach(place)
        if (moved.length > 0) mesh.instanceMatrix.needsUpdate = true
        return kicked
      },
    }
  })
  return { near, leaves, drift: letFall(flat, leafy!) }
}

const AIR = { count: 46, wide: 26, tall: 8.5 }
/** A few leaves in the air around the player, always on their way down. */
const letFall = (leaf: BufferGeometry, leafy: Material): Foliage['drift'] => {
  const random = dice(5)
  const leaves = new InstancedMesh(leaf, leafy, AIR.count)
  const falling = Array.from({ length: AIR.count }, () => ({
    at: new Vector3(random.between(0, AIR.wide), random.between(0, AIR.tall), random.between(0, AIR.wide)), speed: random.between(0.5, 0.95), phase: random.between(0, 6), size: random.between(0.08, 0.14),
  }))
  for (let i = 0; i < AIR.count; i++) leaves.setColorAt(i, new Color(random.pick(FALLEN)))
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
