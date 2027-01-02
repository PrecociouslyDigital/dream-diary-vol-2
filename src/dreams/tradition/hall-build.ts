import { Color, CylinderGeometry, Group, MathUtils, Mesh, MeshBasicMaterial, MeshStandardMaterial, PointLight, Shape, ShapeGeometry, SphereGeometry, SpotLight, Vector2, type Material } from 'three'
import { material, model } from '../../engine/assets.ts'
import { Batch, block, scatter } from '../../engine/kit.ts'
import { fill } from './boxes.ts'
import { climbAt, DOOR, HALL, HINGE, ROOM, SHUT, SLAB, STAIRS, STOREY, STOREYS, TOP, WALL, WELL_ENDS, WINDOW } from './hall-plan.ts'
import { buildStudio, GLOW_AT } from './studio.ts'

/** Paint is dark and glossy up to here, and cream above. */
const DADO = 1.32

const loadPaints = async () => {
  const [low, high, tile, marble, wood, trim] = await Promise.all([
    material('plaster', { color: '#4d5f4c', roughness: 0.42 }), material('plaster', { color: '#cdbb92', roughness: 0.6 }), material('hexTile', { color: '#cfc9b8', roughness: 0.5 }),
    material('marble', { color: '#b9b4a8', roughness: 0.45 }), material('doorWood', { color: '#6a3a22', roughness: 0.4 }), material('plaster', { color: '#cfc6ae', roughness: 0.5 }),
  ])
  return { low, high, tile, marble, wood, trim, iron: new MeshStandardMaterial({ color: '#16161a', roughness: 0.45, metalness: 0.5 }), black: new MeshStandardMaterial({ color: '#1b1c1e', roughness: 0.5 }) }
}
type Paints = Awaited<ReturnType<typeof loadPaints>>

/** A wall in two colours, with a dark stripe between them and a baseboard. `out` is the way it faces. */
const paintWall = (batch: Batch, { low, high, black, trim }: Paints, from: readonly [number, number], to: readonly [number, number], out: readonly [number, number]) => {
  const [[x0, x1], [z0, z1]] = [0, 1].map(i => [Math.min(from[i]!, to[i]!), Math.max(from[i]!, to[i]!)]) as [[number, number], [number, number]]
  fill(batch, low, [x0, 0, z0], [x1, DADO, z1])
  fill(batch, high, [x0, DADO, z0], [x1, HALL.ceiling, z1])
  const [ox, oz] = out
  const skin = (paint: Material, y0: number, y1: number, thick: number) => fill(batch, paint,
    [ox > 0 ? x1 : ox < 0 ? x0 - thick : x0, y0, oz > 0 ? z1 : oz < 0 ? z0 - thick : z0], [ox > 0 ? x1 + thick : ox < 0 ? x0 : x1, y1, oz > 0 ? z1 + thick : oz < 0 ? z0 : z1])
  skin(black, DADO - 0.02, DADO + 0.02, 0.002)
  skin(trim, 0, 0.14, 0.018)
}

/** The wall beside the stairs. The dark paint climbs with them, and levels out on the landings. */
const paintStairWall = (batch: Batch, { low, high, black, trim }: Paints) => {
  const { left, back, front } = HALL
  fill(batch, high, [left - WALL, 0, back], [left, STOREY, front])
  const foot = STAIRS.foot + STAIRS.tread
  /** Points are metres along z, and metres up. */
  const skin = (paint: Material, proud: number, ...points: readonly (readonly [number, number])[]) =>
    batch.add(paint, new ShapeGeometry(new Shape(points.map(([z, y]) => new Vector2(-z, y)))), { at: [left + proud, 0, 0], turn: [0, 90, 0] })
  for (const [paint, proud, from, to] of [[low, 0.002, 0, DADO - 0.02], [black, 0.003, DADO - 0.02, DADO + 0.02], [trim, 0.012, 0, 0.14]] as const) {
    skin(paint, proud, [front, from], [foot, from], [foot, to], [front, to])
    skin(paint, proud, [TOP, from], [back, from], [back, to], [TOP, to])
    const under = from === 0 && paint === low ? -STAIRS.thick : from
    if (paint !== trim) skin(paint, proud, [foot, under], [TOP, STOREY + under], [TOP, STOREY + to], [foot, to])
  }
}

const buildFlight = (batch: Batch, { marble, black, high }: Paints) => {
  const { left, right, foot, steps, rise, tread, thick } = STAIRS
  for (let i = 0; i < steps; i++) {
    const [y, z] = [(i + 1) * rise, foot - i * tread]
    const isLast = i === steps - 1
    fill(batch, black, [left, y - rise - 0.03, z - 0.012], [right, y - 0.03, z])
    if (!isLast) fill(batch, marble, [left, y - 0.03, z - tread - 0.014], [right + 0.015, y, z + 0.025])
  }
  const [run, climb] = [foot + tread - TOP, STOREY]
  const [long, pitch] = [Math.hypot(run, climb), MathUtils.radToDeg(Math.atan2(climb, run))]
  const beam = (paint: Material, x0: number, x1: number, drop: number, deep: number) =>
    batch.add(paint, block(x1 - x0, deep, long), { at: [(x0 + x1) / 2, climb / 2 - drop, (foot + tread + TOP) / 2], turn: [pitch, 0, 0] })
  beam(high, left, right, thick - 0.015, 0.03)
  beam(black, right, right + 0.03, 0.09, 0.3)
}

/** Iron bars under a wooden handrail. One runs up the stairs, and one along the edge of the hall. */
const buildBanisters = (batch: Batch, { iron, wood }: Paints) => {
  const x = STAIRS.right
  const bar = (y: number, z: number, tall: number) => batch.add(iron, block(0.013, tall, 0.013), { at: [x, y + tall / 2, z] })
  for (let z = STAIRS.foot - 0.06; z > TOP + 0.05; z -= STAIRS.tread / 2) bar(climbAt(z) - 0.05, z, 0.95)
  const ends = -0.75
  for (let z = TOP + 0.13; z < ends - 0.05; z += 0.125) bar(0, z, 0.93)
  const rail = (long: number, y: number, z: number, pitch: number) => batch.add(wood, block(0.055, 0.05, long), { at: [x, y, z], turn: [pitch, 0, 0] })
  const [run, climb] = [STAIRS.foot + 0.1 - TOP, STOREY - climbAt(STAIRS.foot + 0.1)]
  rail(Math.hypot(run, climb), STOREY - climb / 2 + 0.91, (STAIRS.foot + 0.1 + TOP) / 2, MathUtils.radToDeg(Math.atan2(climb, run)))
  rail(ends - TOP, 0.95, (ends + TOP) / 2, 0)
  for (const z of [STAIRS.foot + 0.12, TOP + 0.02]) {
    batch.add(wood, block(0.095, 1.16, 0.095), { at: [x, 0.58, z] })
    batch.add(wood, block(0.13, 0.04, 0.13), { at: [x, 1.17, z] })
    batch.add(wood, new SphereGeometry(0.055, 16, 12), { at: [x, 1.235, z] })
  }
}

const buildShell = (batch: Batch, paints: Paints) => {
  const { tile, high, black, trim } = paints
  const { left, right, back, front, ceiling } = HALL
  const rail = STAIRS.right
  for (const [from, to] of [[[left, back], [right, TOP - 0.02]], [[rail, TOP - 0.02], [right, front]], [[left, WELL_ENDS], [rail, front]]] as const) {
    fill(batch, tile, [from[0], -0.05, from[1]], [to[0], 0, to[1]])
    fill(batch, high, [from[0], -SLAB, from[1]], [to[0], -0.05, to[1]])
  }
  // A dark border in the tiles.
  fill(batch, black, [right - 0.16, 0, back + 0.1], [right - 0.1, 0.0015, front])
  fill(batch, black, [left, 0, back + 0.1], [right - 0.16, 0.0015, back + 0.16])
  // Boards cover the edge of the floor, around the well.
  fill(batch, trim, [rail - 0.02, -SLAB - 0.02, TOP], [rail, 0.02, WELL_ENDS])
  fill(batch, trim, [left, -SLAB - 0.02, WELL_ENDS - 0.02], [rail - 0.02, -0.002, WELL_ENDS])

  paintStairWall(batch, paints)
  paintWall(batch, paints, [right, back], [right + WALL, front], [-1, 0])
  paintWall(batch, paints, [left, front], [right, front + WALL], [0, -1])
  const [l, r] = [DOOR.x - DOOR.wide / 2 - 0.02, DOOR.x + DOOR.wide / 2 + 0.02]
  paintWall(batch, paints, [left, back - WALL], [l, back], [0, 1])
  paintWall(batch, paints, [r, back - WALL], [right, back], [0, 1])
  fill(batch, high, [l, DOOR.tall + 0.02, back - WALL], [r, ceiling, back])
  // A window of frosted glass over the foot of the stairs.
  const [w0, w1, sill, head] = [-0.3, 0.6, 1.5, 2.45]
  for (const [x0, y0, x1, y1] of [[w0 - 0.09, sill - 0.09, w1 + 0.09, sill], [w0 - 0.09, head, w1 + 0.09, head + 0.09], [w0 - 0.09, sill, w0, head], [w1, sill, w1 + 0.09, head], [w0, (sill + head) / 2 - 0.02, w1, (sill + head) / 2 + 0.02]] as const)
    fill(batch, trim, [x0, y0, front - 0.03], [x1, y1, front])
  fill(batch, new MeshBasicMaterial({ color: new Color(0.95, 1.1, 1.3) }), [w0, sill, front - 0.006], [w1, head, front - 0.002])
}

/** Splits the door model into the part that swings and the frame that stays. */
const loadDoor = async () => {
  const whole = await model('apartmentDoor')
  const [leaf, frame] = [new Group(), new Group()]
  const parts: Mesh[] = []
  whole.traverse(part => { if (part instanceof Mesh) parts.push(part) })
  for (const part of parts) {
    const found = part.material as MeshStandardMaterial
    if (found.name === 'Door') part.material = Object.assign(found.clone(), { color: new Color('#a8937f') })
    part.castShadow = part.receiveShadow = true
    ;(found.name === 'Frame' ? frame : leaf).add(part)
  }
  return { leaf, frame }
}

const buildGlobe = () => {
  const globe = new Group()
  const glass = new Mesh(new SphereGeometry(0.11, 24, 16), new MeshBasicMaterial({ color: new Color(3.4, 2.7, 1.7) }))
  const cap = new Mesh(new CylinderGeometry(0.07, 0.09, 0.05, 20), new MeshStandardMaterial({ color: '#8a7a50', metalness: 0.8, roughness: 0.4 }))
  cap.position.y = 0.115
  globe.add(glass, cap)
  globe.position.set(GLOBE.x, HALL.ceiling - 0.14, GLOBE.z)
  return globe
}
const GLOBE = { x: 0.6, z: -4 }

type Lamp = PointLight | SpotLight
const point = (colour: string, strength: number, reach: number, [x, y, z]: readonly [number, number, number]) => {
  const light = new PointLight(colour, strength, reach, 1.8)
  light.position.set(x, y, z)
  return light
}
const lightHall = () => {
  const globe = point('#ffd9a0', 7, 7, [GLOBE.x, HALL.ceiling - 0.28, GLOBE.z])
  globe.castShadow = true
  globe.shadow.mapSize.setScalar(1024)
  globe.shadow.bias = -0.0006
  globe.shadow.normalBias = 0.02
  globe.shadow.camera.near = 0.16
  return globe
}
const lightStudio = () => {
  // Daylight through the blinds, aimed so that it reaches out through the gap in the door.
  const day = new SpotLight('#dfeaff', 95, 16, 0.42, 0.5, 1.5)
  day.position.set(WINDOW.x - 0.35, 3.1, ROOM.far - 3)
  day.target.position.set(DOOR.x - 0.1, 0.2, HALL.back + 0.4)
  day.castShadow = true
  day.shadow.mapSize.setScalar(2048)
  day.shadow.bias = -0.0003
  day.shadow.normalBias = 0.01
  day.shadow.camera.near = 1
  const lights = new Group().add(day, day.target, point('#dfe9ff', 4, 6, [WINDOW.x, 1.6, ROOM.far + 0.5]), point('#b45cff', 2.4, 3.4, [GLOW_AT.x, GLOW_AT.y, GLOW_AT.z]))
  return { lights, day }
}

/** Every storey of the building. The door stands open on the upper two, where the player can see it. */
export const buildHallway = async () => {
  const [paints, door, studio, mat] = await Promise.all([loadPaints(), loadDoor(), buildStudio(), model('doormat')])
  const batch = new Batch()
  buildShell(batch, paints)
  buildFlight(batch, paints)
  buildBanisters(batch, paints)
  const storey = new Group()
  const shut = new Group().add(door.leaf.clone(), door.frame.clone())
  door.frame.position.set(DOOR.x, 0, HALL.back)
  mat.position.set(DOOR.x, 0, HALL.back + 0.32)
  storey.add(batch.build(), scatter(shut, SHUT.map(({ at, turn }) => ({ at, turn: [0, turn, 0] as const }))), door.frame, mat, buildGlobe())

  const group = new Group()
  const hinges: Group[] = []
  const globes = new Map<number, PointLight>()
  for (const n of STOREYS) {
    const height = n * STOREY
    const copy = storey.clone()
    copy.position.y = height
    const hinge = new Group()
    hinge.position.set(HINGE.x, height, HINGE.z)
    const leaf = door.leaf.clone()
    leaf.position.set(-DOOR.wide / 2, 0, 0.06)
    hinge.add(leaf)
    group.add(copy, hinge)
    if (n >= 0) {
      const globe = lightHall()
      globe.position.y += height
      globes.set(n, globe)
      group.add(globe)
    }
    if (n < 1) continue
    hinges.push(hinge)
  }
  const { lights, day } = lightStudio()
  // Only one open door can be seen at a time, so the same studio stands behind both of them.
  const home = new Group().add(studio, lights)
  group.add(home)
  for (const light of [...globes.values(), day]) light.shadow.autoUpdate = false
  const castShadows = () => { for (const light of [...globes.values(), day]) light.shadow.needsUpdate = true }
  return {
    group,
    /** Sets how far the door is open, in degrees. */
    swing(open: number) { for (const hinge of hinges) hinge.rotation.y = MathUtils.degToRad(-open) },
    /** Puts the studio behind the open door on one storey. */
    furnish(storey: 1 | 2) {
      if (home.position.y === storey * STOREY) return
      home.position.y = storey * STOREY
      day.shadow.needsUpdate = true
    },
    /** Redraws every shadow. They don't update by themselves. */
    castShadows,
    /** Redraws only the shadows that a moving door or target can change. */
    castNearby() { for (const light of [globes.get(1)!, day]) light.shadow.needsUpdate = true },
  }
}
