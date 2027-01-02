import { Group, MathUtils, Matrix4, Mesh, MeshStandardMaterial, Object3D, Vector3, type Material } from 'three'
import { model } from '../assets.ts'
import { FULL, MUZZLE, SEATED } from './measure.ts'

/** How far the slide travels when the pistol fires, in metres. */
const TRAVEL = 0.042
/** How far a press check pulls the slide back. */
const PEEK = 0.017

/** The model comes laid out in pieces. These put each piece where it belongs on the frame, in the model's own millimetres. */
const move = (x: number, y: number, z: number) => new Matrix4().makeTranslation(x, y, z)
/** The slide and barrel lie on their sides. */
const upright = (across: number) => move(18.15 - across, 111.4, 0).multiply(new Matrix4().makeRotationZ(-Math.PI / 2))
const PLACES = {
  slide: upright(173.45), breech: upright(133.45), barrel: upright(133.45),
  frame: move(0, 0, 0), works: move(0, 51, -141), tube: move(40.05, 0, 95), plate: move(0, 0, 95), round: move(0, 0, 0), spent: move(0, 0, 0),
} as const
type Place = keyof typeof PLACES
const PIECES: readonly (readonly [RegExp, Place])[] = [
  [/^(01_Slide_low|16_Sights)/, 'slide'], [/^(11_Extractor|15_Slide_Cover|05_Firing)/, 'breech'], [/^(02_Barrel|03_Recoil)/, 'barrel'],
  [/^(17_Frame|19_|21_|22_|35_)/, 'frame'], [/^(23_|26_|27_|28_|29_|34_)/, 'works'], [/^33_/, 'tube'], [/^3[02]_/, 'plate'], [/^00_Cartridge_a/, 'round'], [/^00_Cartridge_b/, 'spent'],
]

/** The model is almost the same black all over, so these set the steel apart from the polymer. Metal reflects with its colour, so `bright` multiplies that. */
const FINISHES = {
  steel: { metalness: 1, roughness: 0.58, bright: 2.6 },
  barrel: { metalness: 1, roughness: 0.4, bright: 4.5 },
  polymer: { metalness: 0, roughness: 1.15, bright: 1 },
} as const
type Finish = keyof typeof FINISHES
const FINISH: Partial<Record<Place, Finish>> = { slide: 'steel', breech: 'steel', barrel: 'barrel', frame: 'polymer', tube: 'polymer', plate: 'polymer' }
const finished = (found: Material, finish: Finish): Material => {
  if (!(found instanceof MeshStandardMaterial) || /Sights/.test(found.name)) return found
  const { metalness, roughness, bright } = FINISHES[finish]
  const copy = Object.assign(found.clone(), { metalness, roughness, metalnessMap: null })
  copy.color.multiplyScalar(bright)
  return copy
}

/** Turns the model's millimetres into metres from the grip, facing -z like the camera. */
const FROM_GRIP = new Matrix4().makeScale(0.001, 0.001, 0.001)
  .multiply(new Matrix4().makeRotationY(Math.PI))
  .multiply(move(-18.15, -95, 20))
const TO_MILLIMETRES = new Matrix4().makeScale(1000, 1000, 1000)

/** Where the rounds sit in the magazine, top one first. They zigzag down two columns, which meet at the top. */
const stack = Array.from({ length: FULL }, (_, i) => {
  const height = 112.3 - i * 5.15
  return new Vector3((i % 2 === 0 ? 1 : -1) * Math.min(4.7, i * 1.4), height, (height - 107) * 0.32 - 17).applyMatrix4(move(18.15, 0, 0)).applyMatrix4(FROM_GRIP)
})

export type PistolParts = {
  /** How far back the slide is, as a share of a press check and of a full cycle. */
  slide: { peek: number; cycle: number }
  trigger: number
  rounds: number
  isLoaded: boolean
}

/** A pistol in separate pieces. Its grip is at the origin, and it points along -z. The magazine's origin is its own middle. `show` moves the pieces to match the pistol's state. */
export const loadPistolModel = async () => {
  const found = await model('pistol')
  found.updateMatrixWorld(true)
  const groups = Object.fromEntries(Object.keys(PLACES).map(place => [place, new Group()])) as Record<Place, Group>
  const trigger = new Group()
  const meshes: Mesh[] = []
  found.traverse(part => { if (part instanceof Mesh) meshes.push(part) })
  for (const mesh of meshes) {
    const place = PIECES.find(([name]) => name.test(mesh.name) || name.test(mesh.parent?.name ?? ''))?.[1]
    if (!place) throw new Error(`"${mesh.name}" has no place on the pistol`)
    const matrix = FROM_GRIP.clone().multiply(PLACES[place]).multiply(TO_MILLIMETRES).multiply(mesh.matrixWorld)
    mesh.geometry = mesh.geometry.clone().applyMatrix4(matrix)
    const isTrigger = /^26_Trigger/.test(mesh.name) || /^26_Trigger/.test(mesh.parent?.name ?? '')
    mesh.position.set(0, 0, 0)
    mesh.quaternion.identity()
    mesh.scale.setScalar(1)
    mesh.castShadow = mesh.receiveShadow = true
    const finish = FINISH[place]
    if (finish) mesh.material = finished(mesh.material as Material, finish)
    ;(isTrigger ? trigger : groups[place]).add(mesh)
  }
  const centred = (round: Group) => {
    const mesh = round.children[0] as Mesh
    mesh.geometry.computeBoundingBox()
    const middle = mesh.geometry.boundingBox!.getCenter(new Vector3())
    mesh.geometry.translate(-middle.x, -middle.y, -middle.z)
    return round
  }
  const [live, spent] = [centred(groups.round), centred(groups.spent)]

  const contents = new Group()
  contents.position.copy(SEATED).negate()
  const rounds = stack.map(at => {
    const round = live.clone()
    round.position.copy(at)
    return round
  })
  contents.add(groups.tube, groups.plate, ...rounds)
  const magazine = new Group()
  magazine.add(contents)

  const slide = new Group()
  const chambered = live.clone()
  slide.add(groups.slide, groups.breech)
  const hinge = new Object3D()
  const pin = new Vector3(0, 0.0095, -0.035)
  hinge.position.copy(pin)
  trigger.position.copy(pin).negate()
  hinge.add(trigger)

  const body = new Group()
  body.add(groups.frame, groups.works, hinge, groups.barrel, slide, chambered)
  return {
    body, magazine, spent, live,
    show({ slide: { peek, cycle }, trigger: pulled, rounds: left, isLoaded }: PistolParts) {
      const back = Math.max(peek * PEEK, cycle * TRAVEL)
      slide.position.z = back
      // The back of the barrel drops to unlock from the slide.
      groups.barrel.rotation.x = -MathUtils.degToRad(1.6) * Math.min(1, back / 0.006)
      hinge.rotation.x = pulled * 0.22
      chambered.visible = isLoaded
      // The extractor drags the chambered round back with the slide.
      chambered.position.set(0, MUZZLE.y, -0.0372 + back)
      rounds.forEach((round, i) => { round.visible = i < left })
    },
  }
}
