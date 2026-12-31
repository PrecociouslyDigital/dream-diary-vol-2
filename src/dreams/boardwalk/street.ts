import {
  BoxGeometry, Color, CylinderGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, Scene,
  type Material, type Object3D,
} from 'three'
import { match } from 'ts-pattern'
import { material, model, sky } from '../../engine/assets.ts'
import type { DreamScene, Metres } from '../../engine/dream.ts'
import { Batch, block, cable, dice, glow, scatter, variant, type Placement } from '../../engine/kit.ts'
import { place } from '../../engine/layout.ts'
import { bakeLight } from '../../engine/light.ts'
import type { Solid } from '../../engine/physics.ts'
import { BAY, planFacade, STOREY, type Facade, type Front, type Tint } from './facade.ts'

const BAYS = 7
const STOREYS = 9
const LEFT = -BAYS * BAY / 2
const TOP = STOREYS * STOREY
const WALL = 0.35
const BALCONY = 1.7
const OPPOSITE = 11.5
const FIRST_DREAM_SHOP = 3

/** The staircase zigzags between two landings, in two lanes so that nobody bumps their head. */
const STAIRS = { left: 8.2, right: 13.8, landing: 0.9, lane: 0.95 }

const LIGHT: Record<Tint, Color> = {
  white: new Color(1, 1.08, 1.02), warm: new Color(1.25, 0.88, 0.5), green: new Color(0.72, 1.2, 0.78), pink: new Color(1.3, 0.55, 0.85), blue: new Color(0.6, 0.9, 1.4),
}

const loadMaterials = async () => {
  const [brick, dark, concrete, asphalt, metal, shutter] = await Promise.all([
    material('brick', { color: '#d9b5a6' }), material('brickDark'), material('concrete', { color: '#a9a69f' }),
    material('asphalt', { color: '#777b85', roughness: 0.45 }), material('metal', { color: '#5f6a6e', metalness: 0.4 }), material('corrugated', { color: '#8d9390' }),
  ])
  const see = { alphaTest: 0.4, side: DoubleSide, metalness: 0.5 } as const
  const [mesh, railing] = await Promise.all([material('mesh', { ...see, color: '#7c878b' }), material('meshFine', { ...see, color: '#6f7a7c' })])
  return {
    brick, dark, concrete, asphalt, metal, shutter, mesh, railing,
    glass: new MeshStandardMaterial({ color: '#9fb4b8', transparent: true, opacity: 0.16, roughness: 0.05, metalness: 0.2, depthWrite: false }),
    night: new MeshStandardMaterial({ color: '#0c1014', roughness: 0.12, metalness: 0.6 }),
  }
}
type Materials = Awaited<ReturnType<typeof loadMaterials>>

/** Remembers one glowing material per colour, so that rooms share draw calls. */
const paints = () => {
  const made = new Map<string, MeshBasicMaterial>()
  return (colour: Color) => {
    const key = colour.toArray().map(n => n.toFixed(2)).join()
    const paint = made.get(key) ?? new MeshBasicMaterial({ color: colour })
    made.set(key, paint)
    return paint
  }
}

const GOODS = ['#c8452e', '#e0a030', '#3b7a57', '#2f5d9b', '#e8e0cc', '#b04a7a', '#6d4a2f', '#58a6a6'] as const
const ROOM = { width: 3.3, height: 2.65, depth: 2.6 }

/** The room behind a shop window. Its light is painted on, because nobody walks in. */
const fillRoom = (batch: Batch, detail: Batch, paint: ReturnType<typeof paints>, tint: Tint, seed: number, x: number, y: number) => {
  const random = dice(seed)
  const light = LIGHT[tint]
  const lit = (colour: string, by: number) => paint(new Color(colour).multiply(light).multiplyScalar(by))
  const back = -WALL - ROOM.depth
  const wall = random.pick(['#d8d4c4', '#c9d3cf', '#d9c3a6', '#b9c4c9'])
  const panel = (m: Material, w: number, h: number, d: number, at: Metres, into = batch) => into.add(m, new BoxGeometry(w, h, d), { at })
  panel(lit(wall, 0.62), ROOM.width, ROOM.height, 0.05, [x, y + ROOM.height / 2, back])
  for (const side of [-1, 1]) panel(lit(wall, 0.48), 0.05, ROOM.height, ROOM.depth, [x + side * ROOM.width / 2, y + ROOM.height / 2, back + ROOM.depth / 2])
  panel(lit(wall, 0.7), ROOM.width, 0.05, ROOM.depth, [x, y + ROOM.height, back + ROOM.depth / 2])
  panel(lit('#77706a', 0.4), ROOM.width, 0.05, ROOM.depth, [x, y + 0.02, back + ROOM.depth / 2])
  for (const z of [-0.9, -2]) panel(paint(light.clone().multiplyScalar(9)), 1.3, 0.05, 0.12, [x, y + ROOM.height - 0.08, z])
  for (let shelf = 0; shelf < 4; shelf++) {
    const height = y + 0.35 + shelf * 0.52
    panel(lit('#8a8a86', 0.5), ROOM.width - 0.1, 0.03, 0.4, [x, height, back + 0.25], detail)
    for (let along = -ROOM.width / 2 + 0.2; along < ROOM.width / 2 - 0.15;) {
      const width = random.between(0.1, 0.26)
      const tall = random.between(0.16, 0.4)
      if (random.chance(0.86)) panel(lit(random.pick(GOODS), 0.72), width * 0.9, tall, 0.26, [x + along, height + tall / 2, back + 0.28], detail)
      along += width
    }
  }
}

type Crowd = Record<'awning' | 'lamps' | 'shutter' | 'graffiti' | 'clean' | 'rusted', Placement[]>
const emptyCrowd = (): Crowd => ({ awning: [], lamps: [], shutter: [], graffiti: [], clean: [], rusted: [] })

const wallAround = (batch: Batch, m: Material, x: number, y: number, opening: { width: number; bottom: number; top: number }) => {
  const pier = (BAY - opening.width) / 2
  for (const side of [-1, 1]) batch.add(m, block(pier, STOREY, WALL), { at: [x + side * (opening.width + pier) / 2, y + STOREY / 2, -WALL / 2] })
  const above = STOREY - opening.top
  batch.add(m, block(opening.width, above, WALL), { at: [x, y + STOREY - above / 2, -WALL / 2] })
  if (opening.bottom > 0) batch.add(m, block(opening.width, opening.bottom, WALL), { at: [x, y + opening.bottom / 2, -WALL / 2] })
}

const buildFront = (batch: Batch, detail: Batch, m: Materials, paint: ReturnType<typeof paints>, crowd: Crowd, wall: Material, front: Front, x: number, y: number) =>
  match(front)
    .with({ kind: 'shop' }, ({ tint, seed, cover }) => {
      const width = ROOM.width - 0.1
      wallAround(batch, wall, x, y, { width, bottom: 0, top: 2.6 })
      fillRoom(batch, detail, paint, tint, seed, x, y)
      const door = x + (seed % 2 === 0 ? 1 : -1) * 1.1
      for (const post of [x - width / 2, x + width / 2, door - 0.5, door + 0.5]) detail.add(m.metal, block(0.06, 2.6, 0.08), { at: [post, y + 1.3, -0.12] })
      for (const height of [0.04, 2.12, 2.57]) detail.add(m.metal, block(width, 0.07, 0.08), { at: [x, y + height, -0.12] })
      detail.add(m.glass, new PlaneGeometry(width, 2.6), { at: [x, y + 1.3, -0.12] })
      if (cover === 'awning') crowd.awning.push({ at: [x, y + 2.35, 0.45], scale: 0.95 })
      if (cover === 'lamps') crowd.lamps.push({ at: [x, y + 2.3, 0.45], scale: 1.1 })
    })
    .with({ kind: 'shutter' }, ({ graffiti }) => {
      wallAround(batch, wall, x, y, { width: 2.2, bottom: 0, top: 2.4 })
      batch.add(m.dark, block(2.2, 2.4, 0.1), { at: [x, y + 1.2, -0.3] })
      for (const side of [-1, 1]) crowd[graffiti && side > 0 ? 'graffiti' : 'shutter'].push({ at: [x + side * 0.55, y, -0.08] })
    })
    .with({ kind: 'window' }, ({ lit, aircon }) => {
      wallAround(batch, wall, x, y, { width: 1.9, bottom: 1, top: 2.4 })
      const pane = lit === 'dark' ? m.night : paint(LIGHT[lit].clone().multiplyScalar(0.75))
      batch.add(pane, block(1.9, 1.4, 0.04), { at: [x, y + 1.7, -0.25] })
      for (const post of [-0.95, 0, 0.95]) detail.add(m.metal, block(0.06, 1.4, 0.08), { at: [x + post, y + 1.7, -0.2] })
      for (const height of [1, 2.4]) detail.add(m.concrete, block(2.1, 0.1, 0.45), { at: [x, y + height, -0.14] })
      if (aircon !== 'none') crowd[aircon].push({ at: [x + 0.2, y + 0.02, 0.22] })
    })
    .exhaustive()

const buildFacade = (batch: Batch, detail: Batch, m: Materials, paint: ReturnType<typeof paints>, crowd: Crowd, wall: Material, { storeys }: Facade, left: number) => {
  storeys.forEach((fronts, storey) => {
    const y = storey * STOREY
    fronts.forEach((front, bay) => buildFront(batch, detail, m, paint, crowd, wall, front, left + (bay + 0.5) * BAY, y))
    const width = fronts.length * BAY
    batch.add(m.concrete, block(width, 0.28, 0.16), { at: [left + width / 2, y + STOREY - 0.14, 0.06] })
  })
}

const landingAt = (storey: number) => storey % 2 === 0 ? 'left' : 'right'

const buildBalconies = (batch: Batch, detail: Batch, m: Materials) => {
  const right = LEFT + BAYS * BAY
  const outer = BALCONY + STAIRS.lane * 2
  const pole = (x: number, z: number, height: number) => detail.add(m.metal, new CylinderGeometry(0.045, 0.045, height, 8), { at: [x, height / 2, z] })
  const rail = (from: Metres, to: Metres) => {
    const length = Math.hypot(to[0] - from[0], to[2] - from[2])
    const turn: Metres = [0, Math.abs(to[2] - from[2]) > 0.01 ? 90 : 0, 0]
    const middle = (height: number): Metres => [(from[0] + to[0]) / 2, from[1] + height, (from[2] + to[2]) / 2]
    detail.add(m.railing, tiled(length, 0.85), { at: middle(0.55), turn })
    for (const height of [0.12, 1, 1.08]) detail.add(m.metal, block(length, 0.045, 0.045), { at: middle(height), turn })
    const posts = Math.max(1, Math.round(length / 1.33))
    for (let i = 0; i <= posts; i++) detail.add(m.metal, block(0.04, 1.08, 0.04), {
      at: [from[0] + (to[0] - from[0]) * i / posts, from[1] + 0.54, from[2] + (to[2] - from[2]) * i / posts],
    })
  }

  for (let bay = 0; bay <= BAYS; bay++) pole(LEFT + bay * BAY, BALCONY, TOP + 1.4)
  for (const x of [STAIRS.left, STAIRS.left + STAIRS.landing, STAIRS.right - STAIRS.landing, STAIRS.right]) pole(x, outer, TOP - STOREY + 1.1)

  for (let storey = 1; storey < STOREYS; storey++) {
    const y = storey * STOREY
    batch.add(m.mesh, tiled(right - LEFT, BALCONY), { at: [0, y, BALCONY / 2], turn: [-90, 0, 0] })
    for (const z of [0.08, BALCONY]) detail.add(m.metal, block(right - LEFT, 0.14, 0.06), { at: [0, y - 0.08, z] })
    for (let x = LEFT; x <= right; x += 2) detail.add(m.metal, block(0.05, 0.1, BALCONY), { at: [x, y - 0.07, BALCONY / 2] })
    for (const x of [LEFT, right]) rail([x, y, 0], [x, y, BALCONY])

    const ends = { left: [STAIRS.left, STAIRS.left + STAIRS.landing], right: [STAIRS.right - STAIRS.landing, STAIRS.right] } as const
    const [near, far] = ends[landingAt(storey)]
    rail([LEFT, y, BALCONY], [near, y, BALCONY])
    rail([far, y, BALCONY], [right, y, BALCONY])
    batch.add(m.mesh, tiled(STAIRS.landing, STAIRS.lane * 2), { at: [(near + far) / 2, y, BALCONY + STAIRS.lane], turn: [-90, 0, 0] })
    detail.add(m.metal, block(STAIRS.landing, 0.14, 0.06), { at: [(near + far) / 2, y - 0.08, outer] })
    rail([near, y, outer], [far, y, outer])
    const outside = landingAt(storey) === 'left' ? near : far
    rail([outside, y, BALCONY], [outside, y, outer])
    if (storey % 2 === 1) for (let bay = storey % 4 === 1 ? 0 : 1; bay < 5; bay += 2) {
      detail.add(m.metal, new CylinderGeometry(0.025, 0.025, Math.hypot(BAY, STOREY), 6), { at: [LEFT + (bay + 0.5) * BAY, y - STOREY / 2, BALCONY + 0.05], turn: [0, 0, Math.atan2(BAY, STOREY) * 180 / Math.PI] })
    }
  }
}

/** A flat sheet whose UVs are in metres. */
const tiled = (width: number, height: number) => {
  const sheet = new PlaneGeometry(width, height)
  const uv = sheet.getAttribute('uv')
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * width, uv.getY(i) * height)
  return sheet
}

const flights = Array.from({ length: STOREYS - 1 }, (_, storey) => {
  const [low, high] = [STAIRS.left + STAIRS.landing, STAIRS.right - STAIRS.landing]
  const [from, to] = landingAt(storey) === 'left' ? [low, high] : [high, low]
  return { from, to, bottom: storey * STOREY, z: BALCONY + STAIRS.lane * (storey % 2 === 0 ? 0.5 : 1.5) }
})

const buildStairs = (batch: Batch, m: Materials) => {
  const STEPS = 17
  for (const { from, to, bottom, z } of flights) {
    const run = to - from
    const slope = Math.atan2(STOREY, run) * 180 / Math.PI
    const length = Math.hypot(run, STOREY)
    const middle: Metres = [(from + to) / 2, bottom + STOREY / 2, z]
    for (let step = 1; step <= STEPS; step++) {
      batch.add(m.mesh, tiled(0.27, STAIRS.lane - 0.06), { at: [from + run * (step - 0.5) / STEPS, bottom + STOREY * step / STEPS, z], turn: [-90, 0, 0] })
    }
    for (const side of [-1, 1]) {
      const at = (up: number): Metres => [middle[0], middle[1] + up, z + side * (STAIRS.lane / 2 - 0.03)]
      batch.add(m.metal, block(length, 0.2, 0.035), { at: at(0), turn: [0, 0, slope] })
      batch.add(m.metal, block(length, 0.04, 0.04), { at: at(1), turn: [0, 0, slope] })
      for (let i = 0; i <= 4; i++) batch.add(m.metal, block(0.035, 1, 0.035), { at: [from + run * i / 4, bottom + STOREY * i / 4 + 0.5, at(0)[2]] })
    }
  }
}

const planSolids = (): Solid[] => {
  const right = LEFT + BAYS * BAY
  const outer = BALCONY + STAIRS.lane * 2
  const wall = (from: Metres, to: Metres): Solid => ({
    centre: [(from[0] + to[0]) / 2, from[1] + 0.8, (from[2] + to[2]) / 2],
    size: [Math.abs(to[0] - from[0]) + 0.06, 1.6, Math.abs(to[2] - from[2]) + 0.06],
  })
  const storeys = Array.from({ length: STOREYS - 1 }, (_, i) => i + 1).flatMap(storey => {
    const y = storey * STOREY
    const [near, far] = landingAt(storey) === 'left'
      ? [STAIRS.left, STAIRS.left + STAIRS.landing] : [STAIRS.right - STAIRS.landing, STAIRS.right]
    const outside = landingAt(storey) === 'left' ? near : far
    return [
      { centre: [0, y - 0.05, BALCONY / 2], size: [right - LEFT, 0.1, BALCONY] },
      { centre: [(near + far) / 2, y - 0.05, BALCONY + STAIRS.lane], size: [far - near, 0.1, STAIRS.lane * 2] },
      wall([LEFT, y, BALCONY], [near, y, BALCONY]), wall([far, y, BALCONY], [right, y, BALCONY]),
      wall([near, y, outer], [far, y, outer]), wall([outside, y, BALCONY], [outside, y, outer]),
      wall([LEFT, y, 0], [LEFT, y, BALCONY]), wall([right, y, 0], [right, y, BALCONY]),
    ] satisfies Solid[]
  })
  const stairs = flights.flatMap(({ from, to, bottom, z }): Solid[] => {
    const run = to - from
    const slope = Math.atan2(STOREY, run)
    const ramp = (offset: number, height: number, depth: number, thick: number): Solid => ({
      centre: [(from + to) / 2, bottom + STOREY / 2 + height, z + offset], size: [Math.hypot(run, STOREY), thick, depth], turn: [0, 0, slope * 180 / Math.PI],
    })
    return [ramp(0, -0.07, STAIRS.lane, 0.1), ramp(-STAIRS.lane / 2, 0.7, 0.04, 1), ramp(STAIRS.lane / 2, 0.7, 0.04, 1)]
  })
  return [
    { centre: [0, -0.5, 5], size: [80, 1, 20] },
    { centre: [0, TOP / 2, -0.5], size: [80, TOP, 1] },
    { centre: [0, 5, OPPOSITE + 0.5], size: [80, 10, 1] },
    { centre: [-22, 5, 5], size: [1, 10, 20] }, { centre: [22, 5, 5], size: [1, 10, 20] },
    ...storeys, ...stairs,
  ]
}

/** Signs hang off the balconies edge on, so that you read them from down the street. */
const hangSigns = async (scene: Scene) => {
  const random = dice(8)
  const [tall, bar, set, sushi, palm, cherry, pizza] = await Promise.all((['signTall', 'signBar', 'signSet', 'neonSushi', 'neonPalm', 'neonCherry', 'neonPizza'] as const).map(model))
  const hang = (name: string, sign: Object3D, at: Metres, turn: Metres = [0, 90, 0], scale = 1) => scene.add(place(name, sign, { at, turn, scale }))
  const z = BALCONY + 0.75
  hang('sign bar 1', glow(bar!.clone(), 3.2), [-9.9, STOREY * 2.1, z - 0.2], [0, 90, 0], 1.5)
  hang('sign bar 2', glow(bar!.clone(), 3.2), [6.1, STOREY * 5.2, z - 0.2], [0, 90, 0], 1.3)
  hang('sign tall 1', glow(tall!.clone(), 2.2), [-2.1, STOREY * 3.15, z], [0, 90, 0], 1.6)
  hang('sign tall 2', glow(tall!.clone(), 2.2), [-13.8, STOREY * 5.1, z], [0, 90, 0], 1.6)
  hang('sushi', glow(sushi!, 3), [2.2, STOREY * 2.2, z - 0.1], [0, 90, 0], 1.3)
  hang('palm', glow(palm!, 3.6), [-7.9, STOREY * 4.2, BALCONY + 0.12], [0, 0, 0], 1.3)
  hang('cherry', glow(cherry!, 3.2), [0.2, STOREY * 1.2, BALCONY + 0.12], [0, 0, 0], 1)
  hang('pizza', glow(pizza!, 3.2), [4, STOREY * 3.25, BALCONY + 0.12], [0, 0, 0], 1.25)

  const boxes = Array.from({ length: 18 }, (_, i) => `sign${String(i).padStart(3, '0')}_matSign${String(i).padStart(4, '0')}_0`)
  const casing = new MeshStandardMaterial({ color: '#22262a', roughness: 0.5 })
  for (const [i, name] of boxes.entries()) {
    const face = glow(variant(set!.clone(), name), 1.9)
    const sign = new Group()
    const height = i < 2 ? 0.4 : i < 9 ? 0.8 : i < 15 ? 1.2 : i < 17 ? 1.6 : 2
    const back = face.clone()
    face.position.z = 0.085
    back.position.z = -0.085
    back.rotation.y = Math.PI
    const box = new Mesh(new BoxGeometry(0.46, height + 0.06, 0.16), casing)
    box.position.y = height / 2
    sign.add(face, back, box)
    const storey = 1 + (i * 5) % 7
    hang(`lightbox ${i}`, sign, [LEFT + 1 + ((i * 7) % 11) * 1.95, storey * STOREY + random.between(0, 0.8), BALCONY + 0.36], [0, 90, 0], random.between(1, 1.5))
  }
}

const dressStreet = async (batch: Batch): Promise<Object3D[]> => {
  const black = new MeshStandardMaterial({ color: '#0b0c0d', roughness: 0.7 })
  const random = dice(41)
  const lanterns: Placement[] = []
  for (let line = 0; line < 7; line++) {
    const y = 6.5 + line * 3.1
    const x = random.between(-12, 9)
    const [from, to]: [Metres, Metres] = [[x, y, BALCONY], [x + random.between(-5, 5), y + random.between(-1, 2), OPPOSITE]]
    batch.add(black, cable(from, to, random.between(0.4, 1.1), 0.014), { at: [0, 0, 0] })
    if (line % 3 !== 0) continue
    for (const t of [0.2, 0.4, 0.6, 0.8]) lanterns.push({
      at: [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t - 4 * 0.75 * t * (1 - t) - 0.55, from[2] + (to[2] - from[2]) * t], turn: [0, random.between(0, 360), 0],
    })
  }
  for (let i = 0; i < 9; i++) {
    const x = LEFT + random.between(0, 26)
    const y = STOREY * Math.ceil(random.between(1, 8)) - 0.25
    batch.add(black, cable([x, y, 0.2], [x + random.between(3, 9), y, 0.2], random.between(0.05, 0.3), 0.018), { at: [0, 0, 0] })
  }
  const [lantern, plant, chair, crate, trash, utility] = await Promise.all((['lantern', 'pottedPlant', 'chair', 'crate', 'trashbag', 'utilityBox'] as const).map(model))
  const upstairs = (chance: number, scale: number): Placement[] => Array.from({ length: STOREYS - 1 }, (_, s) => s + 1).flatMap(storey =>
    Array.from({ length: 13 }, (_, i) => i).filter(() => random.chance(chance)).map(i => ({
      at: [LEFT + 0.7 + i * 1.65, storey * STOREY, BALCONY - 0.36] as const, turn: [0, random.between(0, 360), 0] as const, scale: scale * random.between(0.8, 1.15),
    })))
  return [
    scatter(glow(lantern!, 1.6), lanterns),
    scatter(plant!, upstairs(0.2, 0.85)), scatter(chair!, upstairs(0.05, 1)), scatter(crate!, upstairs(0.1, 1.1)),
    place('utility box', utility!, { at: [-5.2, 0, 0.35] }),
    scatter(trash!, [{ at: [5.6, 0, 0.6] }, { at: [6.1, 0, 0.9], turn: [0, 80, 0], scale: 0.85 }, { at: [-12, 0, 0.7], turn: [0, 200, 0] }]),
  ]
}

const facade = planFacade(23, BAYS, STOREYS, 0.62)
const doorways = facade.storeys.flatMap((fronts, storey) => fronts.flatMap((front, bay) =>
  front.kind === 'shop' && storey >= FIRST_DREAM_SHOP ? [{ x: LEFT + (bay + 0.5) * BAY, y: storey * STOREY }] : []))

export const street: DreamScene = {
  name: 'street',
  shot: { feet: [0.5, 0, 9.6], yaw: 9, pitch: 46, fov: 84 },
  picturedAt: 0,
  async load(stage) {
    const scene = new Scene()
    const [m, dusk] = await Promise.all([loadMaterials(), sky('dusk')])
    scene.background = dusk
    scene.backgroundIntensity = 0.32

    const [batch, detail] = [new Batch(), new Batch()]
    const paint = paints()
    const crowd = emptyCrowd()
    buildFacade(batch, detail, m, paint, crowd, m.brick, facade, LEFT)
    buildFacade(batch, detail, m, paint, crowd, m.dark, planFacade(5, 5, 6, 0.2), LEFT - 5 * BAY)
    buildFacade(batch, detail, m, paint, crowd, m.dark, planFacade(6, 5, 7, 0.2), LEFT + BAYS * BAY)
    batch.add(m.brick, block(BAYS * BAY, 1.1, WALL), { at: [0, TOP + 0.55, -WALL / 2] })
    batch.add(m.dark, block(80, TOP * 0.8, 1), { at: [0, TOP * 0.4, OPPOSITE + 0.5] })
    batch.add(m.dark, block(80, TOP + 1, 0.3), { at: [0, TOP / 2, -5] })
    batch.add(m.asphalt, block(80, 0.2, 20), { at: [0, -0.1, 5] })
    batch.add(m.concrete, block(80, 0.12, 2.4), { at: [0, 0.0, 0.9] })
    buildBalconies(batch, detail, m)
    buildStairs(detail, m)
    const [dressing] = await Promise.all([dressStreet(detail), hangSigns(scene)])

    const [awning, lamps, shutters, aircon] = await Promise.all((['awning', 'lampAwning', 'shutterDoor', 'aircon'] as const).map(model))
    const details = [
      ...dressing!, detail.build(),
      scatter(awning!, crowd.awning), scatter(lamps!, crowd.lamps),
      scatter(variant(shutters!.clone(), 'rollershutter_door'), crowd.shutter), scatter(variant(shutters!.clone(), 'rollershutter_door_graffiti'), crowd.graffiti),
      scatter(variant(aircon!.clone(), 'exterior_aircon_unit'), crowd.clean), scatter(variant(aircon!.clone(), 'exterior_aircon_unit_rusted'), crowd.rusted),
    ]
    scene.add(batch.build(), ...details)
    bakeLight(stage, scene, { centre: [0, 16, 5.6], size: [44, 34, 12], probes: [11, 10, 4], bounces: 1 }, details)
    scene.environment = dusk
    scene.environmentIntensity = 0.1

    return {
      scene,
      solids: planSolids(),
      look: { film: 'video', exposure: 1.15, bloom: 0.75, grain: 0.22, vignette: 0.45, saturation: 0.12, contrast: 0.08, fringe: 0.0012 },
      update: (_seconds, { feet }) =>
        doorways.some(d => Math.abs(feet.y - d.y) < 0.5 && Math.abs(feet.x - d.x) < 1.6 && feet.z < 0.42) ? 'leaving' : 'staying',
    }
  },
}
