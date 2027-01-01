import {
  Box3, BufferAttribute, BufferGeometry, Color, DirectionalLight, DoubleSide, Float32BufferAttribute, Group, HalfFloatType, HemisphereLight, LinearMipmapLinearFilter, MeshLambertMaterial, MeshStandardMaterial, OrthographicCamera, Scene, Vector3, WebGLRenderTarget,
  type MeshPhongMaterial, type Object3D, type WebGLRenderer,
} from 'three'
import { arrive, use } from './assets.ts'
import { lightAsLeaves } from './leaves.ts'

const TILE = 512
const TREES = [
  { preset: 'Oak Medium', seed: 4, leaves: '#86a35a' }, { preset: 'Ash Medium', seed: 11, leaves: '#7d9c52' },
  { preset: 'Oak Medium', seed: 29, leaves: '#90a763' }, { preset: 'Ash Large', seed: 7, leaves: '#76944f' },
] as const
/** Where the trees of a grove stand, as across and up in tree heights. The rows climb a slope, and are listed from back to front. */
const GROVE = [[-0.8, 0.95], [-0.05, 1], [0.7, 0.9], [-1.1, 0.5], [-0.4, 0.45], [0.35, 0.52], [1.05, 0.46], [-0.75, 0], [0.05, 0.03], [0.8, 0]] as const
/** How many tree heights tall a picture of a grove is. */
export const GROVE_TALL = 3
const GROVES = 2
const TILES = TREES.length + GROVES

export type Picture = 'tree' | 'grove'
/** Picks one of the pictures, from a number between 0 and 1. */
export const pickPicture = (picture: Picture, roll: number): number => picture === 'tree' ? Math.floor(roll * TREES.length) : TREES.length + Math.floor(roll * GROVES)

/** Takes pictures of a few whole trees and groves from the side, for forests that are always far away. The material goes on a shape from `standBillboards`. */
export const photographTrees = async (renderer: WebGLRenderer): Promise<MeshStandardMaterial> => {
  const { Tree } = await import('@dgreenheck/ez-tree')
  use('ezTree')
  const target = new WebGLRenderTarget(TILE * TILES, TILE, { type: HalfFloatType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, anisotropy: 8 })
  const scene = new Scene()
  const sun = new DirectionalLight('#fff4dc', 5)
  sun.position.set(-0.5, 1, 0.7)
  const held = new Group()
  scene.add(held, sun, new HemisphereLight('#ffffff', '#66705a', 4.5))
  const { autoClear } = renderer
  const clear = { colour: renderer.getClearColor(new Color()), alpha: renderer.getClearAlpha() }
  const photograph = (tile: number, ...subjects: Object3D[]) => {
    held.clear()
    held.add(...subjects)
    held.updateMatrixWorld(true)
    const whole = new Box3().setFromObject(held)
    const [size, centre] = [whole.getSize(new Vector3()), whole.getCenter(new Vector3())]
    const reach = Math.max(size.x, size.y) / 2
    const eye = new OrthographicCamera(-reach, reach, reach, -reach, 0.1, size.z * 3)
    eye.position.set(centre.x, whole.min.y + reach, whole.max.z + size.z)
    target.viewport.set(tile * TILE, 0, TILE, TILE)
    target.scissor.set(tile * TILE, 0, TILE, TILE)
    target.scissorTest = true
    renderer.setRenderTarget(target)
    // Leaf green behind the leaves, so that their edges don't turn black from far away.
    renderer.setClearColor('#2c3820', 0)
    renderer.autoClear = true
    renderer.render(scene, eye)
  }
  const grown: Object3D[] = []
  for (const [i, { preset, seed, leaves }] of TREES.entries()) {
    const tree = new Tree()
    tree.loadPreset(preset)
    Object.assign(tree.options, { seed })
    tree.generate()
    const [bark, leaf] = [tree.branchesMesh.material as MeshPhongMaterial, tree.leavesMesh.material as MeshPhongMaterial]
    await arrive(bark.map, leaf.map)
    // The middle of a crown is in its own shade.
    const shape = tree.leavesMesh.geometry as BufferGeometry
    const position = shape.getAttribute('position')
    const crown = new Box3().setFromBufferAttribute(position as BufferAttribute)
    const [middle, half] = [crown.getCenter(new Vector3()), crown.getSize(new Vector3()).multiplyScalar(0.5)]
    const shade = Array.from({ length: position.count }, (_, n) => {
      const out = new Vector3().fromBufferAttribute(position, n).sub(middle).divide(half)
      const light = 0.3 + 0.7 * Math.min(1, out.length()) ** 1.5
      return [light, light, light]
    })
    shape.setAttribute('color', new Float32BufferAttribute(shade.flat(), 3))
    tree.branchesMesh.material = new MeshLambertMaterial({ map: bark.map, color: '#8d8072' })
    tree.leavesMesh.material = new MeshLambertMaterial({ map: leaf.map, alphaTest: 0.4, side: DoubleSide, color: leaves, vertexColors: true })
    photograph(i, tree)
    const unit = new Box3().setFromObject(tree)
    const standing = new Group().add(tree.clone())
    standing.scale.setScalar(1 / (unit.max.y - unit.min.y))
    grown.push(standing)
  }
  for (let grove = 0; grove < GROVES; grove++) photograph(TREES.length + grove, ...GROVE.map(([x, y], n) => {
    const tree = grown[(n * 3 + grove) % grown.length]!.clone()
    tree.position.set(grove ? -x : x, y, n)
    tree.rotation.y = n * 2.1 + grove
    return tree
  }))
  renderer.setRenderTarget(null)
  renderer.setClearColor(clear.colour, clear.alpha)
  renderer.autoClear = autoClear
  return lightAsLeaves(new MeshStandardMaterial({ map: target.texture, alphaTest: 0.35, side: DoubleSide, roughness: 1, envMapIntensity: 0.9, vertexColors: true }), TILE * TILES, TILE)
}

/** A flat picture that stands at `at` and faces `towards`. `tall` is the height of the whole picture. `picture` comes from `pickPicture`. */
export type Billboard = { at: Vector3; towards: Vector3; tall: number; picture: number; isFlipped: boolean; colour: Color }

/** Joins flat trees into one shape. They are shaded as if they were round. */
export const standBillboards = (trees: readonly Billboard[]): BufferGeometry => {
  const [position, normal, uv, colours, index] = [new Float32Array(trees.length * 12), new Float32Array(trees.length * 12), new Float32Array(trees.length * 8), new Float32Array(trees.length * 12), new Uint32Array(trees.length * 6)]
  const UP = new Vector3(0, 1, 0)
  const CORNERS = [[-0.5, 0], [0.5, 0], [0.5, 1], [-0.5, 1]] as const
  trees.forEach(({ at, towards, tall, picture, isFlipped, colour }, i) => {
    const front = towards.clone().sub(at).normalize()
    // Half way to facing someone who looks down on it.
    front.y *= 0.5
    front.normalize()
    const right = UP.clone().cross(front).normalize()
    const up = front.clone().cross(right)
    CORNERS.forEach(([x, y], corner) => {
      const n = i * 4 + corner
      position.set(at.clone().addScaledVector(right, x * tall).addScaledVector(up, y * tall).toArray(), n * 3)
      normal.set(front.clone().addScaledVector(right, x * 1.5).addScaledVector(UP, y * 0.9).normalize().toArray(), n * 3)
      uv.set([(picture + 0.5 + (isFlipped ? -x : x) * 0.99) / TILES, y], n * 2)
      colours.set(colour.toArray(), n * 3)
    })
    index.set([0, 1, 2, 0, 2, 3].map(corner => i * 4 + corner), i * 6)
  })
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(position, 3))
  geometry.setAttribute('normal', new BufferAttribute(normal, 3))
  geometry.setAttribute('uv', new BufferAttribute(uv, 2))
  geometry.setAttribute('color', new BufferAttribute(colours, 3))
  return geometry.setIndex(new BufferAttribute(index, 1))
}
