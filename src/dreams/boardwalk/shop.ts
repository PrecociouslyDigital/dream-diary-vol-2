import {
  Box3, BoxGeometry, BufferGeometry, CatmullRomCurve3, Color, CylinderGeometry, DoubleSide, ExtrudeGeometry, Float32BufferAttribute, Group, LatheGeometry, MathUtils, Mesh, MeshBasicMaterial, MeshStandardMaterial, Plane, PlaneGeometry, Scene, Shape,
  PointLight, ShapeGeometry, SphereGeometry, TubeGeometry, Vector2, Vector3, Object3D,
} from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { match } from 'ts-pattern'
import { material, model } from '../../engine/assets.ts'
import type { DreamScene, Metres } from '../../engine/dream.ts'
import { Batch, block, cut, dice, fullbright, glazed, scatter, shiftPieces, slice, within, type Placement } from '../../engine/kit.ts'
import { place } from '../../engine/layout.ts'
import type { Loose } from '../../engine/physics.ts'
import { say } from '../../engine/subtitles.ts'
import { captureReflections } from '../../engine/light.ts'
import { hum, loopSound, playSound, popBubble, ringBell } from '../../engine/sound.ts'
import { caramelMess } from './caramel.ts'
import { cashier, panHolder } from './clerk.ts'
import { gasRing } from './flames.ts'
import { chocolateKit, PACK } from './snacks.ts'
import { BESIDE_PAN, BURNER, CARTONS, CEILING, CORNERS, COUNTER, COUNTER_TOP, DOOR, FACES, GUMBALLS, lengthOf, middleOf, PAN, PAN_SHELF, planSolids, RIGHT, turnOf, WALLS, type Point } from './shop-plan.ts'
import { HOOKS, SHELVES, stock, UNIT, type Display, type Goods, type Item } from './stock.ts'

const OUTSIDE = '#8d8f90'

const TUBES: readonly { at: Metres; strength: number }[] = [
  { at: [-2.1, CEILING, -1.7], strength: 1 }, { at: [1.5, CEILING, -1.7], strength: 1 },
  { at: [-1.7, CEILING, -5.3], strength: 1 }, { at: [1.4, CEILING, -5.3], strength: 0.9 },
  { at: [0.5, CEILING, -7.7], strength: 1 }, { at: [0.8, CEILING, -10.6], strength: 0.9 },
]
const FLUORESCENT = new Color(0.93, 1.06, 0.96)
const FLICKERING = 3

const outline = (points: readonly Point[]) => new ShapeGeometry(new Shape(points.map(([x, z]) => new Vector2(x, -z))))

const buildShell = async (batch: Batch): Promise<Object3D[]> => {
  const [tile, panels, plaster] = await Promise.all([
    material('floorTile', { color: '#f2ead2', roughness: 0.7 }), material('ceilingTile', { color: '#ddd6bd', metalness: 0, side: 2 }), material('plaster', { color: '#f4ecca' }),
  ])
  const corners = Object.values(CORNERS)
  const floor = new Mesh(outline(corners), tile)
  floor.rotation.x = -Math.PI / 2
  floor.receiveShadow = true
  const ceiling = new Mesh(outline(corners), panels)
  ceiling.rotation.x = -Math.PI / 2
  ceiling.position.y = CEILING

  const skirting = new MeshStandardMaterial({ color: '#4a4038', roughness: 0.7 })
  for (const wall of WALLS) {
    const [x, z] = middleOf(wall)
    const turn: Metres = [0, turnOf(wall), 0]
    batch.add(plaster, block(0.1, CEILING, lengthOf(wall)), { at: [x, CEILING / 2, z], turn })
    batch.add(skirting, block(0.13, 0.1, lengthOf(wall)), { at: [x, 0.05, z], turn })
  }
  const trim = new MeshStandardMaterial({ color: '#7d8a80', roughness: 0.5 })
  for (const side of [-1, 1]) batch.add(trim, block(0.07, DOOR.height + 0.07, 0.15), { at: [DOOR.x + side * (DOOR.width / 2 + 0.035), (DOOR.height + 0.07) / 2, 0] })
  batch.add(trim, block(DOOR.width, 0.07, 0.15), { at: [DOOR.x, DOOR.height + 0.035, 0] })
  for (const box of liningBoxes()) batch.add(trim, box, { at: [DOOR.x, 0, 0] })
  const lintel = CEILING - DOOR.height
  batch.add(plaster, block(DOOR.width, lintel, 0.1), { at: [DOOR.x, CEILING - lintel / 2, 0] })
  return [floor, ceiling]
}

const SHUT = 0.06

/** A glass door with a bell over it, which swings open for anyone close by. */
const buildDoor = () => {
  const paint = new MeshStandardMaterial({ color: '#5d6b62', roughness: 0.55 })
  const steel = new MeshStandardMaterial({ color: '#b9bcb8', roughness: 0.3, metalness: 0.7 })
  const brass = new MeshStandardMaterial({ color: '#c79a3c', roughness: 0.25, metalness: 0.85 })
  const hinge = new Group()
  hinge.position.set(DOOR.x + DOOR.width / 2, 0, 0)
  const leaf = new Group()
  const [rail, foot] = [0.13, 0.75]
  const part = (m: MeshStandardMaterial, width: number, height: number, x: number, y: number, thick = 0.045) => {
    const piece = new Mesh(new BoxGeometry(width, height, thick), m)
    piece.position.set(x - DOOR.width / 2, y, 0)
    leaf.add(piece)
  }
  for (const side of [-1, 1]) part(paint, rail, DOOR.height, side * (DOOR.width - rail) / 2, DOOR.height / 2)
  part(paint, DOOR.width, foot, 0, foot / 2)
  part(paint, DOOR.width, rail, 0, DOOR.height - rail / 2)
  part(new MeshStandardMaterial({ color: '#dfe8e4', transparent: true, opacity: 0.16, depthWrite: false }), DOOR.width - rail * 2, DOOR.height - foot - rail, 0, (foot + DOOR.height - rail) / 2, 0.008)
  const bar = new Mesh(new CylinderGeometry(0.014, 0.014, 0.4, 8), steel)
  bar.position.set(-DOOR.width + 0.1, 1.05, -0.06)
  hinge.add(leaf, bar)

  // The bracket is on the frame above the hinges. The bell hangs just clear of the top of the door.
  const bracket = new Group()
  bracket.position.set(DOOR.x + DOOR.width / 2 + 0.02, DOOR.height, -0.075)
  const iron = new MeshStandardMaterial({ color: '#6b5226', roughness: 0.4, metalness: 0.7 })
  const plate = new Mesh(new BoxGeometry(0.032, 0.062, 0.008), iron)
  plate.position.set(0, 0.035, -0.004)
  const curl = [[0, 0.035, -0.008], [0.004, 0.09, -0.03], [-0.012, 0.15, -0.045], [-0.055, 0.178, -0.055], [-0.095, 0.16, -0.06], [-0.1, 0.13, -0.06]] as const
  const arm = new Mesh(new TubeGeometry(new CatmullRomCurve3(curl.map(at => new Vector3(...at))), 32, 0.006, 8), iron)
  const bell = new Group()
  bell.position.set(-0.1, 0.13, -0.06)
  const profile = [[0.001, -0.018], [0.019, -0.022], [0.028, -0.036], [0.032, -0.066], [0.038, -0.086], [0.052, -0.1]] as const
  const cup = new Mesh(new LatheGeometry(profile.map(([r, y]) => new Vector2(r, y)), 28), Object.assign(brass, { side: DoubleSide }))
  const clapper = new Mesh(new SphereGeometry(0.012, 12, 8), iron)
  clapper.position.y = -0.1
  const stem = new Mesh(new CylinderGeometry(0.004, 0.004, 0.022, 6), iron)
  stem.position.y = -0.009
  bell.add(cup, clapper, stem)
  bracket.add(plate, arm, bell)

  let [open, shaking] = [0, 0]
  return {
    hinge, bracket,
    jingle() { ringBell(); shaking = 1 },
    get isOpening() { return open > 0.3 },
    update(seconds: number, feet: Vector3): 'opened' | 'shut' | undefined {
      const before = open
      const distance = Math.hypot(feet.x - DOOR.x, feet.z)
      const wanted = distance < 1.05 && Math.abs(feet.y) < 1 ? 1 : 0
      open += (wanted - open) * (1 - Math.exp(-3.5 * seconds))
      shaking *= Math.exp(-1.5 * seconds)
      hinge.rotation.y = -open * 1.75
      bell.rotation.z = Math.sin(performance.now() / 34) * 0.35 * shaking
      return before < SHUT && open >= SHUT ? 'opened' : before >= SHUT && open < SHUT ? 'shut' : undefined
    },
  }
}

const LINING_COLOUR = '#7d8a80'
const LINING = { thick: 0.012, from: 0.115, to: -0.05 }
/** The lining of the doorway. It reaches the face of the street's wall. */
const liningBoxes = () => {
  const { thick, from, to } = LINING
  const [depth, middle] = [from - to, (from + to) / 2]
  return [
    ...[-1, 1].map(side => new BoxGeometry(thick, DOOR.height, depth).translate(side * (DOOR.width - thick) / 2, DOOR.height / 2, middle)),
    new BoxGeometry(DOOR.width, thick, depth).translate(0, DOOR.height - thick / 2, middle),
  ]
}

/** A cheap stand-in for a shop door, shut and lit from behind. The real shop is drawn over it up close. */
export const buildShutDoor = (): Mesh => {
  const painted = (piece: BufferGeometry, colour: string) => {
    const { r, g, b } = new Color(colour)
    const count = piece.getAttribute('position').count
    return piece.setAttribute('color', new Float32BufferAttribute(Array.from({ length: count }, () => [r, g, b]).flat(), 3))
  }
  const leaf = new BoxGeometry(DOOR.width, DOOR.height, 0.045).translate(0, DOOR.height / 2, 0)
  const pane = new BoxGeometry(DOOR.width - 0.26, DOOR.height - 0.88, 0.05).translate(0, (0.75 + DOOR.height - 0.13) / 2, 0.012)
  return new Mesh(mergeGeometries([painted(leaf, '#5d6b62'), painted(pane, '#e4dcc4'), ...liningBoxes().map(box => painted(box, LINING_COLOUR))]), new MeshBasicMaterial({ vertexColors: true }))
}

const buildTubes = () => {
  const housing = new MeshBasicMaterial({ color: '#a89a80' })
  const group = new Group()
  const lamps = TUBES.map(({ at, strength }) => {
    const lit = new MeshBasicMaterial({ color: FLUORESCENT.clone().multiplyScalar(strength) })
    const fitting = new Group()
    const tray = new Mesh(new BoxGeometry(1.3, 0.05, 0.28), housing)
    tray.position.y = -0.025
    fitting.add(tray)
    for (const side of [-0.07, 0.07]) {
      const tube = new Mesh(new CylinderGeometry(0.016, 0.016, 1.2, 8), lit)
      tube.rotation.z = Math.PI / 2
      tube.position.set(0, -0.072, side)
      fitting.add(tube)
    }
    fitting.position.set(...at)
    group.add(fitting)
    return lit
  })
  return { group, lamps }
}

const buildCounter = (batch: Batch) => {
  const [laminate, front] = [new MeshStandardMaterial({ color: '#b98f5e', roughness: 0.45 }), new MeshStandardMaterial({ color: '#d6d1bf', roughness: 0.6 })]
  const slab = (points: readonly Point[], height: number) => new ExtrudeGeometry(new Shape(points.map(([x, z]) => new Vector2(x, -z))), { depth: height, bevelEnabled: false }).rotateX(-Math.PI / 2)
  const TOP = 0.04
  batch.add(laminate, slab(COUNTER_TOP, TOP), { at: [0, COUNTER.height - TOP, 0] })
  // The top overhangs the body on the shopper's side.
  const body = COUNTER_TOP.map(([x, z]): Point => [x === COUNTER.right ? x - 0.03 : x, z === COUNTER.back ? z + 0.03 : z])
  batch.add(front, slab(body, COUNTER.height - TOP), { at: [0, 0, 0] })
}

/** The box that lifts the pan's shelf. */
const buildBox = (batch: Batch) => {
  const wood = new MeshStandardMaterial({ color: '#8a6a45', roughness: 0.8 })
  const batten = new MeshStandardMaterial({ color: '#745737', roughness: 0.8 })
  const { x, z, scale, box } = PAN_SHELF
  const [width, front] = [UNIT.length * scale + 0.06, z + UNIT.depth * scale + 0.01]
  batch.add(wood, block(width, box, front - z), { at: [x, box / 2, (front + z) / 2] })
  for (const up of [0.03, box - 0.03]) batch.add(batten, block(width + 0.02, 0.05, 0.02), { at: [x, up, front + 0.005] })
  for (const side of [-1, 1]) batch.add(batten, block(0.05, box, 0.022), { at: [x + side * (width / 2 - 0.02), box / 2, front + 0.006] })
}

const enamel = new MeshStandardMaterial({ color: '#b7b5a6', roughness: 0.5 })
const wire = new MeshStandardMaterial({ color: '#c4c8c8', roughness: 0.3, metalness: 0.6 })
const rail = new MeshStandardMaterial({ color: '#7fae2c', roughness: 0.5 })

const buildHook = (): Group => {
  const hook = new Group()
  const arm = new Mesh(new CylinderGeometry(0.0032, 0.0032, HOOKS.length, 6), wire)
  arm.rotation.x = Math.PI / 2
  arm.position.z = HOOKS.length / 2
  const tip = new Mesh(new CylinderGeometry(0.0032, 0.0032, 0.03, 6), wire)
  tip.position.set(0, 0.014, HOOKS.length)
  hook.add(arm, tip)
  return hook
}

/** The half of a unit that a side of hooks needs: a back panel and a deck. */
const buildHookSides = (batch: Batch) => {
  for (const { unit, side, display } of FACES) {
    if (display.kind !== 'hooks') continue
    const add = (m: MeshStandardMaterial, size: Metres, at: Metres) => batch.add(m, block(...size), within(unit, { at: [side * at[0], at[1], at[2]] }))
    add(enamel, [0.02, UNIT.height, UNIT.length], [0.012, UNIT.height / 2, 0])
    add(enamel, [UNIT.depth, 0.03, UNIT.length], [UNIT.depth / 2, HOOKS.deck - 0.017, 0])
    add(enamel, [0.02, HOOKS.deck - 0.03, UNIT.length], [UNIT.depth - 0.03, HOOKS.deck / 2 - 0.02, 0])
    add(rail, [0.012, 0.04, UNIT.length], [UNIT.depth, HOOKS.deck - 0.02, 0])
  }
}

/** Real shelves for the sides that need them, cut from a supermarket shelving model. */
const shelfSides = async (): Promise<Object3D> => {
  const unit = slice(await model('storeShelves'), 'z', -2.35, -1.15)
  const side = slice(unit, 'x', 0.005, 1)
  const size = new Box3().setFromObject(side).getSize(new Vector3())
  side.scale.set(UNIT.depth / size.x, UNIT.height / size.y, UNIT.length / size.z)
  side.position.x = UNIT.depth / 2
  const holder = new Group()
  holder.add(side)
  return scatter(holder, FACES.filter(f => f.display.kind === 'shelves').map(f => within(f.unit, { at: [0, 0, 0], turn: [0, f.side === 1 ? 0 : 180, 0] })))
}

const itemsIn = (display: Display): Item[] => match(display)
  .with({ kind: 'shelves' }, ({ theme }) => [...theme])
  .with({ kind: 'hooks' }, ({ rows, deck }) => [...rows, ...deck])
  .exhaustive()

/** Each face is stocked separately, so that it can be hidden. */
const stockShop = async () => {
  const items = [...new Set(FACES.flatMap(f => itemsIn(f.display)))]
  const models = new Map(await Promise.all(items.map(async item => [item, item === 'chocolate kit' ? chocolateKit() : await model(item)] as const)))
  const sizes = new Map([...models].map(([item, m]): [Item, Goods] => {
    const size = new Box3().setFromObject(m).getSize(new Vector3())
    return [item, item === 'chocolate kit' ? { item, ...PACK } : { item, width: size.x, height: size.y, depth: size.z }]
  }))
  const hook = buildHook()
  const goods = new Group()
  const faces = stock(FACES, sizes, 14).map((stocked, i) => {
    const { unit, side } = FACES[i]!
    const [panel, out] = [unit, within(unit, { at: [side, 0, 0] })].map(({ at }) => new Vector3(...at)) as [Vector3, Vector3]
    const shown = new Group()
    if (stocked.hooks.length > 0) shown.add(scatter(hook, stocked.hooks))
    for (const [item, placements] of stocked.goods) shown.add(scatter(models.get(item)!, placements))
    goods.add(shown)
    return { shown, front: new Plane().setFromNormalAndCoplanarPoint(out.sub(panel).normalize(), panel) }
  })
  return {
    goods,
    /** Hides the goods behind back panels. `eye` is in the shop's own coordinates. */
    hideBacks(eye: Vector3) { for (const { shown, front } of faces) shown.visible = front.distanceToPoint(eye) > 0 },
    showAll() { for (const { shown } of faces) shown.visible = true },
  }
}

const DISH = { bowl: 0.128, floor: 0.0062, rim: { height: 0.045, radius: 0.096 }, handle: 0.33, scale: 1.55 }
/** She rolls the pan this far by its handle, in radians. It stays on the burner, resting on its edge. */
const ROLL = 1.05
/** Which way the pan rolls, in degrees. The handle sticks out at a right angle to this. */
const TOWARDS_PLAYER = 32

const buildPan = async () => {
  const [pan, burner] = await Promise.all([model('pan'), model('burner')])
  const ring = gasRing()
  burner.add(ring.mesh)
  let loudness = 0
  let loops: ReturnType<typeof loopSound>[] = []
  const { food, cook } = await caramelMess(size => { if (loudness > 0.05) popBubble(size, 0.12 * loudness) })
  food.position.y = DISH.floor
  const handled = new Group()
  pan.position.z = -DISH.bowl
  handled.add(pan)
  handled.rotation.y = Math.PI / 2
  const grip = new Object3D()
  grip.position.set(-DISH.handle, DISH.rim.height, 0)
  const dish = new Group()
  dish.add(handled, food, grip)
  dish.scale.setScalar(DISH.scale)
  return {
    pan: place('pan', dish, { at: PAN, turn: [0, TOWARDS_PLAYER, 0] }),
    burner: place('burner', burner, { at: BURNER }),
    startSound() {
      loops = [loopSound('simmer'), loopSound('bubbles')]
      return () => { for (const loop of loops) loop.stop(); loops = []; loudness = 0 }
    },
    /** The pan gets louder as you come closer. */
    listen(metresAway: number) {
      loudness = 1 / (1 + (metresAway / 1.3) ** 2)
      loops.forEach((loop, i) => loop.setVolume(loudness * (i === 0 ? 0.5 : 0.4)))
    },
    grip: () => grip.getWorldPosition(new Vector3()),
    update(seconds: number, tilt: number) {
      const angle = tilt * ROLL
      dish.rotation.x = angle
      dish.position.y = Math.max(0, DISH.rim.radius * Math.sin(angle) - DISH.rim.height * Math.cos(angle)) * DISH.scale
      cook(seconds, angle, tilt)
      ring.burn(seconds)
    },
  }
}

/** The register comes with its cash drawer open. */
const shutDrawer = ({ min, max }: Box3) => min.z > -0.01 && max.y < 0.115 ? new Vector3(0, 0, -0.19) : undefined

const buildClutter = async (): Promise<Object3D[]> => {
  const [register, cards, cartons, gumball, crab, beach, jar] = await Promise.all(
    (['register', 'postcards', 'cartons', 'gumball', 'magnetCrab', 'magnetBeach', 'catGold'] as const).map(model))
  const random = dice(6)
  const onRight = (z: number): Metres => [CORNERS.frontRight[0] + (CORNERS.backRight[0] - CORNERS.frontRight[0]) * (z / -12) - 0.08, 0, z]
  const facing: Metres = [0, turnOf(RIGHT) + 90, 0]
  const magnets = (seed: number): Placement[] => Array.from({ length: 40 }, (_, i) => i).filter(i => i % 2 === seed).map(i => ({
    at: [-0.42 + (i % 8) * 0.12, 0.08 + Math.floor(i / 8) * 0.125, 0.02], turn: [0, 0, random.between(-12, 12)],
  }))
  const magnetBoard = new Group()
  const steel = new Mesh(new PlaneGeometry(1.05, 0.72), new MeshStandardMaterial({ color: '#d9dbd3', roughness: 0.4 }))
  steel.position.set(0, 0.34, 0.012)
  magnetBoard.add(steel, scatter(crab!, magnets(0)), scatter(beach!, magnets(1)))
  const up = ([x, , z]: Metres, y: number): Metres => [x, y, z]
  return [
    place('register', shiftPieces(register!, shutDrawer), { at: [-2.35, COUNTER.height, -0.5], turn: [0, -90, 0], scale: 0.85 }),
    place('counter cat', jar!, { at: [-2.23, COUNTER.height, -2.6], turn: [0, 80, 0], scale: 1.3 }),
    place('postcards', cards!, { at: up(onRight(-1.5), 1.55), turn: facing, scale: 1.4 }),
    place('magnets', magnetBoard, { at: up(onRight(-1.5), 0.75), turn: facing }),
    place('gumball machine', glazed(gumball!, (u, v) => u < 0.46 && v < 0.955), { at: GUMBALLS.at, turn: [0, -80, 0] }),
    scatter(cartons!, CARTONS),
  ]
}

const at = (x: number, z: number) => new Vector3(x, 0, z)
/** A security camera that turns to watch the shopper. */
const buildCamera = async () => {
  const JOINT = 0.11
  const whole = await model('camera')
  const [mount, head] = [cut(whole, 'y', -1, JOINT), cut(whole, 'y', JOINT, 1)]
  head.position.y = -JOINT
  const neck = new Group()
  neck.position.y = JOINT
  neck.add(head)
  const hanging = new Group()
  hanging.rotation.z = Math.PI
  hanging.add(mount, neck)
  const body = place('security camera', hanging, { at: [-3.7, CEILING, -0.75] })
  let [pan, tilt] = [Math.PI / 2, 0]
  return {
    body,
    /** Motors turn it, so it lags a little behind. */
    watch(seconds: number, eye: Vector3) {
      const way = eye.clone().sub(body.position)
      const turn = Math.atan2(way.x, way.z) - pan
      const most = 1.1 * seconds
      pan += MathUtils.clamp(Math.atan2(Math.sin(turn), Math.cos(turn)), -most, most)
      tilt += MathUtils.clamp(Math.atan2(-way.y - JOINT, Math.hypot(way.x, way.z)) - tilt, -most, most)
      body.rotation.y = pan
      // It hangs upside down, so tipping up the model tips the lens down.
      neck.rotation.x = -tilt
    },
  }
}

const LINES = {
  hello: 'Let me know if you need help finding anything',
  special: 'Our house special: caramel kettle chip and shrimp',
  goodbye: 'Stop by again anytime',
}

/** She greets the shopper once they are this many metres in from the door. */
const GREETING = 2

/** Stepping this far out through the door leaves the shop. */
const LEFT_BEHIND = 0.9

/** The wet floor sign. It clatters over when someone walks into it. */
const buildSign = async () => {
  const sign = place('wet floor sign', await model('wetFloor'), { at: [-2.35, 0, -4.6], turn: [0, 24, 0] })
  const [standing, facing] = [sign.position.clone(), sign.quaternion.clone()]
  let [quiet, now] = [0, 0]
  return {
    sign,
    standUp() {
      sign.position.copy(standing)
      sign.quaternion.copy(facing)
    },
    rest(seconds: number) { now += seconds },
    loose: {
      prop: sign, kilograms: 0.9,
      onKnock(speed: number) {
        if (now < quiet) return
        quiet = now + 0.07
        void playSound('clatter', Math.min(0.55, speed * 0.22))
      },
    } satisfies Loose,
  }
}

const buildRoom = async () => {
  const [batch, fine] = [new Batch(), new Batch()]
  const surfaces = await buildShell(batch)
  buildCounter(batch)
  buildBox(batch)
  buildHookSides(fine)
  const { group: tubes, lamps } = buildTubes()
  const door = buildDoor()
  const [units, { goods, hideBacks, showAll }, pan, clutter, wet, camera] = await Promise.all([shelfSides(), stockShop(), buildPan(), buildClutter(), buildSign(), buildCamera()])
  const [clerk, woman] = await Promise.all([cashier(at(-3.05, -1.9)), panHolder({ beside: new Vector3(...BESIDE_PAN), pan: new Vector3(...PAN), grip: pan.grip })])

  const room = new Group()
  for (const part of [await batch.buildSlowly(), door.hinge, door.bracket, units, await fine.buildSlowly(), goods, pan.burner, ...clutter, wet.sign, camera.body, clerk.body, woman.body, ...surfaces]) room.add(fullbright(part))
  room.add(tubes, pan.pan)

  const flicker = lamps[FLICKERING]!
  const random = dice(2)
  let [time, next] = [0, 0]
  return {
    room,
    door,
    pan,
    clerk,
    woman,
    wet,
    camera,
    /** Hides what the player should not see from the street. `eye` is in world coordinates. */
    seeFromStreet(eye: Vector3) {
      door.bracket.visible = false
      hideBacks(room.worldToLocal(eye.clone()))
    },
    showAll() {
      door.bracket.visible = true
      showAll()
    },
    reset() {
      wet.standUp()
      woman.leave()
    },
    flicker(seconds: number) {
      time += seconds
      if (time < next) return
      flicker.color.copy(FLUORESCENT).multiplyScalar(random.chance(0.7) ? 0.9 : random.between(0.45, 1))
      next = time + random.between(0.03, random.chance(0.2) ? 1.4 : 0.12)
    },
  }
}
let built: ReturnType<typeof buildRoom> | undefined
/** The one shop, which the alley shows through its door before you walk in. */
export const theShop = () => built ??= buildRoom()

export const shop: DreamScene = {
  name: 'shop',
  shot: { feet: [DOOR.x, 0, -0.55], yaw: 19, pitch: -7, fov: 82 },
  picturedAt: 1,
  closeUps: {
    pan: { shot: { feet: [1, 0, -10.72], yaw: 4, pitch: 0, fov: 66 }, picturedAt: 8 },
    caramel: { shot: { feet: [0.98, 0, -10.95], yaw: 7, pitch: 4, fov: 30 }, picturedAt: 9 },
    nametag: { shot: { feet: [-1.75, 0, -1.9], yaw: 90, pitch: -28, fov: 40 }, picturedAt: 1 },
    clerk: { shot: { feet: [1.05, 0, -10.75], yaw: 38, pitch: -6, fov: 84 }, picturedAt: 8 },
    feet: { shot: { feet: [1.2, 0, -10.6], yaw: 38, pitch: -44, fov: 84 }, picturedAt: 8 },
    before: { shot: { feet: [0.85, 0, -10], yaw: 0, pitch: 0, fov: 72 }, picturedAt: 1 },
    counter: { shot: { feet: [0.2, 0, -1.6], yaw: 84, pitch: -4, fov: 72 }, picturedAt: 1 },
    register: { shot: { feet: [-1.5, 0, -0.9], yaw: 82, pitch: -20, fov: 74 }, picturedAt: 1 },
    camera: { shot: { feet: [-1.9, 0, -3.4], yaw: 146, pitch: 17, fov: 34 }, picturedAt: 5 },
    sign: { shot: { feet: [-1.2, 0, -3], yaw: 38, pitch: -28, fov: 72 }, picturedAt: 1 },
    gumballs: { shot: { feet: [1.9, 0, -2.2], yaw: -112, pitch: -22, fov: 60 }, picturedAt: 1 },
    bell: { shot: { feet: [0.9, 0, -1.5], yaw: 194, pitch: 22, fov: 34 }, picturedAt: 1 },
    outside: { shot: { feet: [0.75, 0, -0.8], yaw: 172, pitch: 0, fov: 78 }, picturedAt: 2 },
  },
  async load(stage) {
    const { room, door, pan, clerk, woman, wet, camera, flicker, showAll, reset } = await theShop()
    const scene = new Scene()
    scene.background = new Color(OUTSIDE)

    // Only the pan reacts to light. This one makes the caramel look wet.
    const glint = new PointLight(FLUORESCENT, 5)
    glint.position.set(0.5, CEILING - 0.1, -10.4)
    scene.add(glint)

    const moveIn = () => {
      room.position.set(0, 0, 0)
      room.visible = true
      showAll()
      scene.add(room)
    }
    moveIn()
    await captureReflections(stage, scene, [PAN[0], 2.2, -9.6], 1)
    return {
      scene,
      solids: planSolids(),
      loose: [wet.loose],
      look: { film: 'none' },
      begin() {
        moveIn()
        reset()
        let hasRung = false
        let hasSeenPan = false
        const said = new Set<string>()
        const sayOnce = (line: string) => {
          if (said.has(line)) return
          said.add(line)
          say(line)
        }
        return {
          startSound() {
            const [tubes, quiet] = [hum(), pan.startSound()]
            tubes.setNearness(1)
            return () => { tubes.stop(); quiet() }
          },
          update(seconds, player) {
            flicker(seconds)
            if (Math.hypot(player.feet.x - DOOR.x, player.feet.z) > GREETING) sayOnce(LINES.hello)
            wet.rest(seconds)
            clerk.update(player)
            camera.watch(seconds, player.eye.position)
            // The first ring is the door shutting behind the player. After that, it rings when they open it.
            if (door.update(seconds, player.feet) === (hasRung ? 'opened' : 'shut')) {
              hasRung = true
              door.jingle()
            }
            hasSeenPan ||= woman.isDone
            if (hasSeenPan && door.isOpening) sayOnce(LINES.goodbye)
            pan.listen(Math.hypot(player.feet.x - PAN[0], player.feet.z - PAN[2]))
            pan.update(seconds, MathUtils.smoothstep(woman.update(seconds, player), 0, 1))
            if (woman.isLifting) sayOnce(LINES.special)
            return player.feet.z > LEFT_BEHIND ? 'leaving' : 'staying'
          },
        }
      },
    }
  },
}
