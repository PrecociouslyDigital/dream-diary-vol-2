import { Color, BoxGeometry, CylinderGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, Vector3, type BufferGeometry, type Material, type Object3D } from 'three'
import { material, model } from '../../engine/assets.ts'
import { dice, scatter, type Placement } from '../../engine/kit.ts'
import { growLeaves, leafMaterial, type Tuft } from '../../engine/leaves.ts'
import { weather } from '../../engine/light.ts'
import { Quads } from '../../engine/quads.ts'
import { benches, COLUMN, columns, doorways, ESCALATOR, grille, MALL, planters, RAIL, SHOP, shops, TALL, UPSTAIRS } from './mall-plan.ts'
import { buildShops } from './mall-shops.ts'
import { STAIRS } from './stairwell.ts'

const { left, right, edge, front, back, bay, ceiling, beam } = MALL
const [GREY, WHITE] = [new Color('#d4d8da'), new Color('#ffffff')]

const loadMaterials = async () => {
  const [rough, marble, black, plaster] = await Promise.all([material('concrete', { vertexColors: true, roughness: 0.95 }), material('marble', { vertexColors: true, roughness: 0.5 }), material('blackMarble', { vertexColors: true, roughness: 0.4 }), material('plaster', { vertexColors: true, roughness: 0.95 })])
  return {
    concrete: weather(rough, 1.1), marble, black, plaster,
    brass: new MeshStandardMaterial({ vertexColors: true, color: '#80694a', metalness: 0.9, roughness: 0.42 }),
    plain: new MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: DoubleSide }),
    lit: new MeshStandardMaterial({ vertexColors: true, color: 'black', emissive: new Color(1, 0.86, 0.68), emissiveIntensity: 5 }),
    glass: new MeshStandardMaterial({ color: '#b8ccc8', transparent: true, opacity: 0.1, roughness: 0.05, depthWrite: false }),
    ivy: leafMaterial({ growth: 'clump', leaves: 110, long: 46, seed: 21 }), strands: leafMaterial({ growth: 'strands', leaves: 330, long: 26, seed: 22 }), litter: leafMaterial({ growth: 'clump', leaves: 16, long: 34, seed: 23 }),
  }
}
type Materials = Awaited<ReturnType<typeof loadMaterials>>
type Spot = ReturnType<Quads['at']>

/** A concrete ceiling of deep square wells. */
const buildCeiling = (quads: Quads, concrete: Material) => {
  const [CELL, RIB, DEEP, SPLAY] = [1.5, 0.15, 0.55, 0.1]
  for (let x = left; x < right - 0.1; x += CELL) for (let z = edge; z < front - 0.1; z += CELL) {
    const { quad } = quads.at({ at: [x, ceiling, z] })
    const square = (inset: number, y: number) => [[inset, y, inset], [CELL - inset, y, inset], [CELL - inset, y, CELL - inset], [inset, y, CELL - inset]] as const
    const [outer, rim, top] = [square(0, 0), square(RIB, 0), square(RIB + SPLAY, DEEP)]
    for (let i = 0; i < 4; i++) {
      const next = (i + 1) % 4
      quad(concrete, GREY, outer[i]!, outer[next]!, rim[next]!, rim[i]!)
      quad(concrete, GREY, rim[i]!, rim[next]!, top[next]!, top[i]!)
    }
    quad(concrete, GREY, top[0], top[1], top[2], top[3])
  }
}

/** The bare concrete that everything else hangs on. */
const buildShell = (quads: Quads, { concrete }: Materials) => {
  buildCeiling(quads, concrete)
  const under = ({ quad }: Spot, [x0, x1]: readonly [number, number], y: number, [z0, z1]: readonly [number, number]) => quad(concrete, GREY, [x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1])
  for (let x = left; x < right; x += bay) {
    const spot = quads.at({ at: [x, 0, 0] })
    const { box } = spot
    // A deep beam along the open side, the roof over it, and the edge of the floor.
    box(concrete, GREY, [bay / 2, beam, 0.2], [bay, ceiling + 1.5 - beam, 1.4])
    under(spot, [0, bay], beam, [-0.5, 0.9])
    box(concrete, GREY, [bay / 2, ceiling + 0.7, back / 2], [bay, 0.8, back + 1])
    under(spot, [0, bay], ceiling + 0.7, [edge - 0.5, back + 0.5])
    box(concrete, GREY, [bay / 2, -1.4, 0], [bay, 1.38, 0.9])
    box(concrete, GREY, [bay / 2, 0, back + 0.25], [bay, ceiling + 1, 0.5])
    const { y, thick } = UPSTAIRS
    box(concrete, GREY, [bay / 2, y - thick, (UPSTAIRS.edge + back) / 2], [bay, thick, back - UPSTAIRS.edge])
    under(spot, [0, bay], y - thick, [UPSTAIRS.edge, front])
  }
  const spot = quads.at({ at: [UPSTAIRS.wide.from, 0, 0] })
  const long = UPSTAIRS.wide.to - UPSTAIRS.wide.from
  spot.box(concrete, GREY, [long / 2, UPSTAIRS.y - UPSTAIRS.thick, (UPSTAIRS.wide.edge + UPSTAIRS.edge) / 2], [long, UPSTAIRS.thick, UPSTAIRS.edge - UPSTAIRS.wide.edge])
  under(spot, [0, long], UPSTAIRS.y - UPSTAIRS.thick, [UPSTAIRS.wide.edge, UPSTAIRS.edge])
  doorways.forEach(({ x, z }, i) => {
    const { box } = quads.at({ at: [x + (i === 0 ? -0.25 : 0.25), 0, 0] })
    const [z0, z1] = [z - STAIRS.wide / 2, z + STAIRS.wide / 2]
    box(concrete, GREY, [0, -1.4, (z0 - 1) / 2], [0.5, ceiling + 3, z0 + 1])
    box(concrete, GREY, [0, 0, (z1 + back) / 2], [0.5, ceiling + 1, back - z1])
    box(concrete, GREY, [0, STAIRS.head, z], [0.5, ceiling - STAIRS.head + 1, STAIRS.wide])
    spot.quad(concrete, GREY, [x - UPSTAIRS.wide.from - 0.25, STAIRS.head, z0], [x - UPSTAIRS.wide.from + 0.25, STAIRS.head, z0], [x - UPSTAIRS.wide.from + 0.25, STAIRS.head, z1], [x - UPSTAIRS.wide.from - 0.25, STAIRS.head, z1])
  })
}

const buildColumns = (concrete: MeshStandardMaterial): Object3D => {
  const shape = new CylinderGeometry(COLUMN.wide / 2, COLUMN.wide / 2, beam + 1.6, 40, 1, true) as BufferGeometry
  const uv = shape.getAttribute('uv')
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * COLUMN.wide * Math.PI, uv.getY(i) * (beam + 1.6))
  const bare = new MeshStandardMaterial({ map: concrete.map, normalMap: concrete.normalMap, roughness: 0.95, color: '#a6bad2' })
  const group = new Group()
  for (const x of columns) {
    const column = new Mesh(shape, bare)
    column.position.set(x, (beam + 1.6) / 2, COLUMN.z)
    column.castShadow = column.receiveShadow = true
    group.add(column)
  }
  return group
}

/** White slabs between bands of black. It is separate from the rest of the hall so that it can be polished. */
const buildFloor = async ({ marble, black }: Materials): Promise<Object3D> => {
  const quads = new Quads(1000)
  const { quad } = quads.at({ at: [0, 0, 0] })
  const flat = (surface: Material, colour: Color, x0: number, x1: number, z0: number, z1: number, y = 0) => quad(surface, colour, [x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0])
  const random = dice(90)
  const SLAB = 1.5
  for (let x = left; x < right - 0.1; x += SLAB) for (let z = edge - 0.45; z < front; z += SLAB) {
    const shade = random.between(0.84, 1)
    flat(marble, new Color(shade, shade * 0.985, shade * 0.96), x + 0.004, x + SLAB - 0.004, z + 0.004, z + SLAB - 0.004)
  }
  flat(black, new Color('#555'), left, right, edge - 0.45, front, -0.004)
  for (const x of columns) flat(black, WHITE, x - 0.35, x + 0.35, edge - 0.45, front, 0.002)
  for (const z of [2.55, 7.35]) flat(black, WHITE, left, right, z - 0.18, z + 0.18, 0.0025)
  return quads.build()
}

/** Brass posts with glass between them, and two rails. */
const buildRail = (quads: Quads, { brass, glass }: Materials, panes: Group, from: readonly [x: number, z: number], to: readonly [x: number, z: number], y: number, missing: (i: number) => boolean) => {
  const long = Math.hypot(to[0] - from[0], to[1] - from[1])
  const turn = Math.atan2(from[1] - to[1], to[0] - from[0]) * 180 / Math.PI
  const { box } = quads.at({ at: [from[0], y, from[1]], turn: [0, turn, 0] })
  const spans = Math.round(long / 1.5)
  const pane = pool(`${(long / spans).toFixed(3)}`, () => new Mesh(boxShape(long / spans - 0.14, RAIL.tall - 0.3, 0.014), glass))
  for (let i = 0; i <= spans; i++) {
    const x = i / spans * long
    box(brass, WHITE, [x, 0, 0], [0.05, RAIL.tall, 0.05])
    if (i === spans || missing(i)) continue
    const copy = pane.clone()
    copy.position.set(from[0], y, from[1])
    copy.rotation.y = turn * Math.PI / 180
    copy.translateX(x + long / spans / 2).translateY(0.08 + (RAIL.tall - 0.3) / 2)
    panes.add(copy)
  }
  box(brass, WHITE, [long / 2, RAIL.tall, 0], [long, 0.05, 0.085])
  box(brass, WHITE, [long / 2, RAIL.tall - 0.17, 0], [long, 0.03, 0.03])
}
const pools = new Map<string, Mesh>()
const pool = (key: string, make: () => Mesh) => {
  const known = pools.get(key) ?? make()
  pools.set(key, known)
  return known
}
const boxShape = (w: number, h: number, d: number) => new CylinderGeometry(Math.SQRT1_2, Math.SQRT1_2, 1, 4, 1).rotateY(Math.PI / 4).scale(w, h, d)

const dress = async (): Promise<Group> => {
  const [lamp, paradise, monstera, palm, fern, escalator] = await Promise.all([model('ringLamp'), model('birdOfParadise'), model('monstera'), model('youngPalm'), model('fern'), model('escalator')])
  const random = dice(5)
  const ferns: Placement[] = planters.flatMap(({ at: [x, z], size: [w, d] }) => Array.from({ length: 5 }, (_, i): Placement => ({ at: [x + (i / 4 - 0.5) * (w - 0.9), TALL.planter - 0.08, z + random.between(-0.15, 0.15) * d], turn: [0, random.between(0, 360), 0], scale: random.between(0.75, 1.15) })))
  const lamps: Placement[] = [-22.5, -13.5, -4.5, 4.5, 13.5, 22.5].map((x, i) => ({ at: [x, ceiling - 1.62, 5.2], turn: [0, i * 40, 0] }))
  // The same lamps as in the station.
  lamp.traverse(part => { if (part instanceof Mesh && part.material instanceof MeshStandardMaterial) part.material = part.material.name === 'Material_47' ? new MeshStandardMaterial({ color: 'black', emissive: new Color(1, 0.9, 0.74), emissiveIntensity: 2.2 }) : new MeshStandardMaterial({ color: '#8f6c38', metalness: 0.9, roughness: 0.4 }) })
  escalator.scale.setScalar(1.36)
  escalator.rotation.y = -Math.PI / 2
  escalator.position.set((ESCALATOR.from + ESCALATOR.to) / 2, -1, ESCALATOR.z)
  const group = new Group().add(
    scatter(lamp, lamps),
    scatter(paradise, [{ at: [-24.6, 0, 9.9], turn: [0, 40, 0], scale: 1.25 }, { at: [-8.6, 0, 9.9], turn: [0, 160, 0], scale: 1.3 }, { at: [-19.2, 0, 2.3], turn: [0, 250, 0], scale: 1.15 }, { at: [8.3, 0, 2.2], turn: [0, 90, 0], scale: 1.2 }, { at: [25.2, 0, 9.6], turn: [0, 90, 0], scale: 1.3 }]),
    scatter(monstera, [{ at: [-7.7, 0, 2], turn: [0, 30, 0], scale: 1.1 }, { at: [-16.9, 0, 10.4], turn: [0, 110, 0] }, { at: [16.2, 0, 10.2], turn: [0, 200, 0], scale: 1.1 }]),
    scatter(palm, [{ at: [-22.5, 0.4, 7.6], scale: 1.25 }, { at: [18.8, 0.4, 7.4], turn: [0, 100, 0], scale: 1.35 }, { at: [3.4, 0.4, 2.2], turn: [0, 190, 0], scale: 0.9 }]),
    scatter(fern, ferns), escalator,
  )
  group.traverse(part => { part.castShadow = part.receiveShadow = true })
  return group
}

const LEAVES = ['#54842c', '#659438', '#467528', '#7aa342', '#8db04e'] as const
/** Ivy has got in over the edge of the roof. It hangs from the beam, climbs down the columns, and crawls over the floor. */
const planIvy = () => {
  const random = dice(61)
  const [clumps, hanging, litter]: [Tuft[], Tuft[], Tuft[]] = [[], [], []]
  const green = () => new Color(random.pick(LEAVES)).multiplyScalar(random.between(0.7, 1.05))
  const thick = (x: number) => Math.max(0, Math.min(1, 0.5 + 0.55 * Math.sin(x * 0.83 + 0.6) + 0.35 * Math.sin(x * 2.3)))
  for (let x = left; x < right; x += 0.1) {
    const lush = thick(x)
    if (random.chance(lush)) clumps.push({ at: new Vector3(x, beam + random.between(0, 0.7), -0.55 - random.between(0, 0.15)), out: new Vector3(0, 0.2, -1).normalize(), size: random.between(0.35, 0.7), colour: green() })
    if (random.chance(lush * 0.85)) hanging.push({ at: new Vector3(x, beam + 0.15, random.between(-0.62, -0.3)), out: new Vector3(0, 0, random.chance(0.5) ? 1 : -1), size: random.between(0.5, 0.9) + lush * random.between(0.2, 1.5), colour: green(), isHanging: true })
  }
  for (const [i, x] of columns.entries()) {
    const long = [0, 5.6, 3.1, 6.1, 2.2, 4.8, 0][i]!
    const start = random.between(0, 6)
    for (let y = 0; y < long; y += 0.028) {
      const spread = 0.5 + 0.9 * (1 - y / long)
      const angle = start + Math.sin(y * 1.1) * 0.8 + random.between(-spread, spread)
      const out = new Vector3(Math.cos(angle), 0, Math.sin(angle))
      clumps.push({ at: new Vector3(x, beam - y, COLUMN.z).addScaledVector(out, COLUMN.wide / 2 + 0.05), out, size: random.between(0.24, 0.5), colour: green() })
    }
  }
  // Over the planters and out across the floor.
  for (const { at: [x, z], size: [w, d] } of planters) for (let i = 0; i < 90; i++) {
    const [dx, dz] = [random.between(-w / 2, w / 2), random.pick([-1, 1]) * d / 2]
    const down = random.roll() ** 1.6
    clumps.push({ at: new Vector3(x + dx, TALL.planter + 0.05 - down * 0.5, z + dz * 1.04), out: new Vector3(0, 0.5, Math.sign(dz)).normalize(), size: random.between(0.2, 0.4), colour: green() })
  }
  // Runners start at a column and wander across the floor.
  for (const column of [1, 1, 1, 3, 3, 3, 3, 4, 5, 5, 5] as const) {
    let [x, z, way] = [columns[column]!, COLUMN.z + 0.3, random.between(-2.6, 0.5)]
    const long = random.between(2, 5.5)
    for (let along = 0; along < long; along += 0.035) {
      way += random.between(-0.16, 0.16)
      x += Math.cos(way) * 0.035
      z = Math.max(RAIL.z + 0.15, z - Math.sin(way) * 0.035)
      const spread = 0.34 * (1 - along / long) + 0.05
      const isOnColumn = Math.hypot(x - columns[column]!, z - COLUMN.z) < COLUMN.wide / 2
      if (!isOnColumn) clumps.push({ at: new Vector3(x + random.between(-spread, spread), random.between(0.03, 0.05 + spread * 0.5), z + random.between(-spread, spread)), out: new Vector3(random.between(-0.5, 0.5), 1, random.between(-0.5, 0.5)).normalize(), size: random.between(0.14, 0.3), colour: green() })
    }
  }
  // Dead leaves blow in from the open side.
  for (let i = 0; i < 260; i++) {
    const z = RAIL.z + random.roll() ** 2 * 6
    litter.push({ at: new Vector3(random.between(left, right), random.between(0.008, 0.02), z), out: new Vector3(0, 1, 0), size: random.between(0.3, 0.75), colour: new Color(random.pick(['#a8813f', '#8f5f2e', '#b89a52', '#7a4a28', '#94913f'])).multiplyScalar(random.between(0.6, 1)) })
  }
  return { clumps, hanging, litter }
}

/** Bars across the stairs down to the station. They are unlit, like the stairs. */
export const buildGrille = (): Object3D => {
  const { centre: [x, y, z], size: [, , wide] } = grille()
  const dark = new MeshBasicMaterial({ color: '#15171a' })
  const group = new Group()
  const bar = (size: readonly [number, number, number], at: readonly [number, number, number]) => {
    const part = new Mesh(new BoxGeometry(...size), dark)
    part.position.set(...at)
    group.add(part)
  }
  for (let along = -wide / 2; along <= wide / 2 + 0.01; along += wide / 22) bar([0.022, 4, 0.022], [x, y, z + along])
  for (const up of [-0.5, 0.6, 1.7]) bar([0.03, 0.05, wide], [x, y + up, z])
  return group
}

/** The whole mall. `floor` is a separate part, for `polish`. `details` are too small to matter when the light is baked. */
export const buildHall = async (): Promise<{ hall: Group; floor: [Mesh, ...Mesh[]]; props: Group; details: Object3D[] }> => {
  const m = await loadMaterials()
  const quads = new Quads(18)
  const panes = new Group()
  buildShell(quads, m)
  const gone = new Set([3, 21, 22])
  buildRail(quads, m, panes, [left, RAIL.z], [right, RAIL.z], 0, i => gone.has(i))
  const { y, edge: lip, wide } = UPSTAIRS
  for (const [from, to] of [[[left, lip], [wide.from, lip]], [[wide.to, lip], [right, lip]], [[wide.from, wide.edge], [wide.to, wide.edge]], [[wide.to, wide.edge], [wide.to, lip]]] as const) buildRail(quads, m, panes, from, to, y, () => false)
  const goods = await buildShops(quads, m)
  for (const { x, y } of shops) {
    // Downstairs the doors stand open.
    const wide = y === 0 ? SHOP.wide / 2 - SHOP.door : SHOP.wide / 2
    for (const side of [-1, 1]) {
      const pane = pool(`shop ${wide}`, () => new Mesh(boxShape(wide, SHOP.tall, 0.012), m.glass)).clone()
      pane.position.set(x + side * (SHOP.wide - wide) / 2, y + SHOP.tall / 2, front - 0.08)
      panes.add(pane)
    }
  }
  for (const { at: [x, z], size: [w, d] } of planters) {
    const { box } = quads.at({ at: [x, 0, z] })
    for (const side of [-1, 1]) { box(m.marble, WHITE, [0, 0, side * (d / 2 - 0.06)], [w, TALL.planter, 0.12]); box(m.marble, WHITE, [side * (w / 2 - 0.06), 0, 0], [0.12, TALL.planter, d]) }
    box(m.plain, new Color('#3b2f24'), [0, 0, 0], [w - 0.2, TALL.planter - 0.08, d - 0.2])
  }
  for (const { at: [x, z], size: [w, d] } of benches) {
    const { box } = quads.at({ at: [x, 0, z] })
    for (const side of [-1, 1]) box(m.black, WHITE, [side * (w / 2 - 0.35), 0, 0], [0.3, TALL.bench - 0.1, d - 0.14])
    box(m.marble, WHITE, [0, TALL.bench - 0.1, 0], [w, 0.1, d])
  }
  const ivy = planIvy()
  const leaves = ([['clumps', m.ivy], ['hanging', m.strands], ['litter', m.litter]] as const).map(([kind, leafy], i) => {
    const mesh = new Mesh(growLeaves(ivy[kind], i), leafy)
    mesh.castShadow = mesh.receiveShadow = true
    return mesh
  })
  const [walls, floor, props] = await Promise.all([quads.build(), buildFloor(m), dress()])
  const floors: Mesh[] = []
  floor.traverse(part => { if (part instanceof Mesh) floors.push(part) })
  panes.traverse(part => { part.renderOrder = 1 })
  return { hall: new Group().add(walls, floor, props, goods, buildColumns(m.concrete), panes, ...leaves), floor: floors as [Mesh, ...Mesh[]], props, details: [props, goods, panes, ...leaves] }
}
