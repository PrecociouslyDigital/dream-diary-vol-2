import {
  Box3, BoxGeometry, Color, CylinderGeometry, Float32BufferAttribute, Group, MathUtils, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, Scene, Shape,
  PointLight, ShapeGeometry, SphereGeometry, Vector2, Vector3, Object3D,
} from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { match } from 'ts-pattern'
import { material, model } from '../../engine/assets.ts'
import type { DreamScene, Metres } from '../../engine/dream.ts'
import { Batch, block, dice, fullbright, scatter, slice, within, type Placement } from '../../engine/kit.ts'
import { place } from '../../engine/layout.ts'
import { captureReflections } from '../../engine/light.ts'
import { hum, loopSound, popBubble, ringBell } from '../../engine/sound.ts'
import { caramelMess } from './caramel.ts'
import { clerk } from './clerk.ts'
import { chocolateKit, PACK } from './snacks.ts'
import { BESIDE_PAN, CEILING, CORNERS, COUNTER, DOOR, FACES, lengthOf, middleOf, PAN, planSolids, RIGHT, turnOf, WALLS, type Point } from './shop-plan.ts'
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
  const lintel = CEILING - DOOR.height
  batch.add(plaster, block(DOOR.width, lintel, 0.1), { at: [DOOR.x, CEILING - lintel / 2, 0] })
  return [floor, ceiling]
}

const SHUT = 0.06

/** A glass door with a bell on it, which swings open for anyone close by. */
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
  const bell = new Group()
  bell.position.set(-DOOR.width / 2, DOOR.height - 0.06, -0.09)
  const cup = new Mesh(new SphereGeometry(0.038, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), brass)
  const spring = new Mesh(new CylinderGeometry(0.004, 0.004, 0.09, 6), brass)
  spring.position.y = 0.07
  bell.add(cup, spring)
  hinge.add(leaf, bar, bell)

  let [open, shaking] = [0, 0]
  return {
    hinge,
    jingle() { ringBell(); shaking = 1 },
    /** Whether the door has just swung shut. */
    update(seconds: number, feet: Vector3): boolean {
      const before = open
      const distance = Math.hypot(feet.x - DOOR.x, feet.z)
      const wanted = distance < 1.05 && Math.abs(feet.y) < 1 ? 1 : 0
      open += (wanted - open) * (1 - Math.exp(-3.5 * seconds))
      shaking *= Math.exp(-1.5 * seconds)
      hinge.rotation.y = -open * 1.75
      bell.rotation.z = Math.sin(performance.now() / 34) * 0.35 * shaking
      return before >= SHUT && open < SHUT
    },
  }
}

/** A cheap stand-in for the door, shut and lit from behind. It fills the doorways the shop is not behind. */
export const buildShutDoor = (): Mesh => {
  const [frame, glow] = [new Color('#5d6b62'), new Color('#e4dcc4')]
  const pieces = ([[DOOR.width, DOOR.height, 0.045, 0, DOOR.height / 2, 0, frame], [DOOR.width - 0.26, DOOR.height - 0.88, 0.05, 0, (0.75 + DOOR.height - 0.13) / 2, 0.002, glow]] as const).map(([w, h, d, x, y, z, colour]) => {
    const piece = new BoxGeometry(w, h, d).translate(x, y, z)
    const count = piece.getAttribute('position').count
    return piece.setAttribute('color', new Float32BufferAttribute(Array.from({ length: count }, () => colour.toArray()).flat(), 3))
  })
  return new Mesh(mergeGeometries(pieces), new MeshBasicMaterial({ vertexColors: true }))
}

const buildTubes = () => {
  const housing = new MeshStandardMaterial({ color: '#cfd1c8', roughness: 0.5 })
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
  const { at, size } = COUNTER
  batch.add(laminate, block(size[0], 0.04, size[2]), { at: [at[0], size[1] - 0.02, at[2]] })
  batch.add(front, block(size[0] - 0.06, size[1] - 0.04, size[2] - 0.06), { at: [at[0], (size[1] - 0.04) / 2, at[2]] })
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

const stockShop = async (): Promise<Object3D[]> => {
  const items = [...new Set(FACES.flatMap(f => itemsIn(f.display)))]
  const models = new Map(await Promise.all(items.map(async item => [item, item === 'chocolate kit' ? chocolateKit() : await model(item)] as const)))
  const sizes = new Map([...models].map(([item, m]): [Item, Goods] => {
    const size = new Box3().setFromObject(m).getSize(new Vector3())
    return [item, item === 'chocolate kit' ? { item, ...PACK } : { item, width: size.x, height: size.y, depth: size.z }]
  }))
  const { goods, hooks } = stock(FACES, sizes, 14)
  return [scatter(buildHook(), hooks), ...[...goods].map(([item, placements]) => scatter(models.get(item)!, placements))]
}

const DISH = { bowl: 0.128, floor: 0.012, rim: { height: 0.045, radius: 0.096 }, handle: 0.33, scale: 1.55 }
/** She rolls the pan this far by its handle, in radians. It stays on the burner, resting on its edge. */
const ROLL = 1.05
/** Which way the pan rolls, in degrees. The handle sticks out at a right angle to this. */
const TOWARDS_PLAYER = 32

const buildPan = async () => {
  const [pan, burner] = await Promise.all([model('pan'), model('burner')])
  let loudness = 0
  let loops: ReturnType<typeof loopSound>[] = []
  const { food, cook } = caramelMess(size => { if (loudness > 0.05) popBubble(size, 0.14 * loudness) })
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
    burner: place('burner', burner, { at: [PAN[0], PAN[1] - 0.1, PAN[2]] }),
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
      cook(seconds, tilt)
    },
  }
}

const buildClutter = async (): Promise<Object3D[]> => {
  const [register, sign, camera, cards, cartons, gumball, crab, beach, jar] = await Promise.all(
    (['register', 'wetFloor', 'camera', 'postcards', 'cartons', 'gumball', 'magnetCrab', 'magnetBeach', 'catGold'] as const).map(model))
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
    place('register', register!, { at: [COUNTER.at[0], COUNTER.size[1], COUNTER.at[2] + 0.45], turn: [0, -90, 0], scale: 0.85 }),
    place('counter cat', jar!, { at: [COUNTER.at[0] + 0.12, COUNTER.size[1], COUNTER.at[2] - 0.7], turn: [0, 80, 0], scale: 1.3 }),
    place('wet floor sign', sign!, { at: [-2.35, 0, -4.6], turn: [0, 24, 0] }),
    place('security camera', camera!, { at: [-3.9, CEILING - 0.42, -0.5], turn: [0, 120, 0] }),
    place('postcards', cards!, { at: up(onRight(-1.5), 1.55), turn: facing, scale: 1.4 }),
    place('magnets', magnetBoard, { at: up(onRight(-1.5), 0.75), turn: facing }),
    place('gumball machine', gumball!, { at: [3.15, 0, -2.75], turn: [0, -80, 0] }),
    scatter(cartons!, [
      { at: [3.45, 0, -0.45], turn: [0, 20, 0] }, { at: [3.4, 0.34, -0.45], turn: [0, 65, 0], scale: 0.85 },
      { at: [1.8, 0, -9.75], turn: [0, 5, 0] }, { at: [1.82, 0.34, -9.78], turn: [0, 40, 0], scale: 0.8 },
    ]),
  ]
}

const at = (x: number, z: number) => new Vector3(x, 0, z)
/** Anyone this far from the middle of the shop has walked off into the grey. */
const LOST = 15

const buildRoom = async () => {
  const [batch, fine] = [new Batch(), new Batch()]
  const surfaces = await buildShell(batch)
  buildCounter(batch)
  buildHookSides(fine)
  const { group: tubes, lamps } = buildTubes()
  const door = buildDoor()
  const [units, goods, pan, clutter] = await Promise.all([shelfSides(), stockShop(), buildPan(), buildClutter()])
  const woman = await clerk({ counter: at(-3.05, -1.9), beside: new Vector3(...BESIDE_PAN), pan: new Vector3(...PAN), grip: pan.grip })

  const room = new Group()
  for (const part of [batch.build(), door.hinge, units, fine.build(), ...goods, pan.burner, ...clutter, woman.body, ...surfaces]) room.add(fullbright(part))
  room.add(tubes, pan.pan)

  const flicker = lamps[FLICKERING]!
  const random = dice(2)
  let [time, next] = [0, 0]
  return {
    room,
    door,
    pan,
    woman,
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
    clerk: { shot: { feet: [1.05, 0, -10.75], yaw: 38, pitch: -6, fov: 84 }, picturedAt: 8 },
    before: { shot: { feet: [0.85, 0, -10], yaw: 0, pitch: 0, fov: 72 }, picturedAt: 1 },
    counter: { shot: { feet: [0.2, 0, -1.6], yaw: 84, pitch: -4, fov: 72 }, picturedAt: 1 },
    outside: { shot: { feet: [0.75, 0, -0.8], yaw: 172, pitch: 0, fov: 78 }, picturedAt: 2 },
  },
  async load(stage) {
    const { room, door, pan, woman, flicker } = await theShop()
    const scene = new Scene()
    scene.background = new Color(OUTSIDE)

    // Only the pan reacts to light. This one makes the caramel look wet.
    const glint = new PointLight(FLUORESCENT, 5)
    glint.position.set(0.5, CEILING - 0.1, -10.4)
    scene.add(glint)

    const arrive = () => {
      room.position.set(0, 0, 0)
      scene.add(room)
    }
    arrive()
    let hasRung = false
    captureReflections(stage, scene, [PAN[0], 2.2, -9.6], 1)
    return {
      scene,
      arrive,
      solids: planSolids(),
      look: { film: 'none' },
      startSound() {
        const quiet = [hum(), pan.startSound()]
        return () => { for (const stop of quiet) stop() }
      },
      update(seconds, player) {
        flicker(seconds)
        if (door.update(seconds, player.feet) && !hasRung) {
          hasRung = true
          door.jingle()
        }
        pan.listen(Math.hypot(player.feet.x - PAN[0], player.feet.z - PAN[2]))
        pan.update(seconds, MathUtils.smoothstep(woman.update(seconds, player), 0, 1))
        return Math.hypot(player.feet.x, player.feet.z + 6) > LOST ? 'leaving' : 'staying'
      },
    }
  },
}
