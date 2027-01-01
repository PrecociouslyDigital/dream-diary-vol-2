import { Color, CylinderGeometry, DoubleSide, Group, Mesh, MeshStandardMaterial, Vector3, type BufferGeometry, type Material, type Object3D } from 'three'
import { match } from 'ts-pattern'
import { material, model } from '../../engine/assets.ts'
import { dice, scatter, type Placement } from '../../engine/kit.ts'
import { growLeaves, leafMaterial, type Tuft } from '../../engine/leaves.ts'
import { weather } from '../../engine/light.ts'
import { Quads } from '../../engine/quads.ts'
import { benches, COLUMN, columns, doorways, ESCALATOR, MALL, planters, RAIL, SHOP, shops, TALL, UPSTAIRS } from './mall-plan.ts'
import { buildEscalator } from './escalator.ts'
import { buildShops } from './mall-shops.ts'
import { frameArch, spandrels, STAIRS } from './stairwell.ts'

const { left, right, edge, front, back, bay, ceiling, beam } = MALL
const [GREY, WHITE, PALE] = [new Color('#d4d8da'), new Color('#ffffff'), new Color('#f2f0ea')]

const loadMaterials = async () => {
  const [rough, marble, black, plaster, soil] = await Promise.all([material('concrete', { vertexColors: true, roughness: 0.95 }), material('marble', { vertexColors: true, roughness: 0.5 }), material('blackMarble', { vertexColors: true, roughness: 0.4 }), material('plaster', { vertexColors: true, roughness: 0.95 }), material('rootySoil', { vertexColors: true, roughness: 1 })])
  return {
    concrete: weather(rough, 1.1), marble, black, plaster, soil, piers: black.clone(),
    brass: new MeshStandardMaterial({ vertexColors: true, color: '#80694a', metalness: 0.9, roughness: 0.42 }),
    plain: new MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: DoubleSide }),
    lit: new MeshStandardMaterial({ vertexColors: true, color: 'black', emissive: new Color(1, 0.86, 0.68), emissiveIntensity: 5 }),
    glass: new MeshStandardMaterial({ color: '#0c1614', transparent: true, opacity: 0.1, roughness: 0.3, depthWrite: false }), window: new MeshStandardMaterial({ color: '#1a2422', transparent: true, roughness: 1, depthWrite: false }),
    ivy: leafMaterial({ growth: 'clump', leaves: 110, long: 46, seed: 21 }), strands: leafMaterial({ growth: 'strands', leaves: 330, long: 26, seed: 22 }),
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
    box(concrete, GREY, [bay / 2, beam, 0.2], [bay, ceiling + 1.4 - beam, 1.4])
    under(spot, [0, bay], beam, [-0.5, 0.9])
    box(concrete, GREY, [bay / 2, ceiling + 0.7, back / 2 + 0.05], [bay, 0.8, back + 0.9])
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
    // The stairwell brings its own walls, so these stop just short of it, behind the frame.
    const clear = STAIRS.wide / 2 + 0.06
    const [z0, z1] = [z - clear, z + clear]
    box(concrete, GREY, [0, -1.4, (z0 - 1) / 2], [0.5, ceiling + 3, z0 + 1])
    box(concrete, GREY, [0, 0, (z1 + back) / 2], [0.5, ceiling + 1, back - z1])
    box(concrete, GREY, [0, STAIRS.head + 0.06, z], [0.5, ceiling - STAIRS.head + 1, clear * 2])
    const inwards = i === 0 ? 1 : -1
    // Along the wall from left to right, as seen from the hall.
    const { quad } = quads.at({ at: [x, 0, z], turn: [0, inwards * 90, 0] })
    // The frame is an arch, so this fills in the corners above it.
    for (const side of [-1, 1]) { const [l, r] = [side * STAIRS.wide / 2, side * (clear + 0.01)].toSorted((a, b) => a - b) as [number, number]; quad(concrete, GREY, [l, 1, 0.002], [r, 1, 0.002], [r, STAIRS.head + 0.07, 0.002], [l, STAIRS.head + 0.07, 0.002]) }
    for (const [a, b, c, d] of spandrels) quad(concrete, GREY, [a[0], a[1], 0.002], [b[0], b[1], 0.002], [c[0], c[1] + 0.07, 0.002], [d[0], d[1] + 0.07, 0.002])
    frameArch({ broad: 0.32, out: 0.06, put: (across, up, out) => [across, up, out], draw: ([a, b, c, d], facing) => match(facing).with('out', () => quad(concrete, PALE, d, a, b, c)).with('in', () => quad(concrete, PALE, a, b, c, d)).with('away', () => quad(concrete, PALE, a, d, c, b)).exhaustive() })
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
  for (let x = left; x < right - 0.1; x += SLAB) for (let z = edge - 0.45; z < front - 0.06; z += SLAB) {
    const shade = random.between(0.84, 1)
    flat(marble, new Color(shade, shade * 0.985, shade * 0.96), x + 0.004, x + SLAB - 0.004, z + 0.004, Math.min(z + SLAB, front) - 0.004)
  }
  flat(black, new Color('#555'), left, right, edge - 0.45, front, -0.004)
  for (const x of columns) flat(black, WHITE, x - 0.35, x + 0.35, edge - 0.45, front, 0.003)
  for (const z of [2.55, 7.35]) flat(black, WHITE, left, right, z - 0.18, z + 0.18, 0.006)
  return quads.build()
}

/** Brass posts with glass between them, and two rails. */
const buildRail = (quads: Quads, { brass, glass }: Materials, panes: Group, posts: Set<string>, from: readonly [x: number, z: number], to: readonly [x: number, z: number], y: number, missing: (i: number) => boolean) => {
  const long = Math.hypot(to[0] - from[0], to[1] - from[1])
  const turn = Math.atan2(from[1] - to[1], to[0] - from[0]) * 180 / Math.PI
  const { box } = quads.at({ at: [from[0], y, from[1]], turn: [0, turn, 0] })
  const spans = Math.max(1, Math.round(long / 1.5))
  const pane = pool(`${(long / spans).toFixed(3)}`, () => new Mesh(boxShape(long / spans - 0.14, RAIL.tall - 0.3, 0.014), glass))
  for (let i = 0; i <= spans; i++) {
    const x = i / spans * long
    // Two rails that meet share the post at the corner.
    const post = [from[0] + (to[0] - from[0]) * i / spans, y, from[1] + (to[1] - from[1]) * i / spans].map(n => n.toFixed(2)).join()
    if (!posts.has(post)) box(brass, WHITE, [x, 0, 0], [0.05, RAIL.tall, 0.05])
    posts.add(post)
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

const dress = async (): Promise<{ props: Group; roll(seconds: number): void }> => {
  const [lamp, paradise, monstera, palm, fern, { escalator, roll }] = await Promise.all([model('ringLamp'), model('birdOfParadise'), model('monstera'), model('youngPalm'), model('fern'), buildEscalator()])
  const random = dice(5)
  const ferns: Placement[] = planters.flatMap(({ at: [x, z], size: [w, d] }) => Array.from({ length: 5 }, (_, i): Placement => ({ at: [x + (i / 4 - 0.5) * (w - 0.9), TALL.planter - 0.08, z + random.between(-0.15, 0.15) * d], turn: [0, random.between(0, 360), 0], scale: random.between(0.75, 1.15) })))
  const lamps: Placement[] = [-22.5, -13.5, -4.5, 4.5, 13.5, 22.5].map((x, i) => ({ at: [x, ceiling - 1.62, 5.2], turn: [0, i * 40, 0] }))
  // The same lamps as in the station.
  lamp.traverse(part => { if (part instanceof Mesh && part.material instanceof MeshStandardMaterial) part.material = part.material.name === 'Material_47' ? new MeshStandardMaterial({ color: 'black', emissive: new Color(1, 0.9, 0.74), emissiveIntensity: 2.2 }) : new MeshStandardMaterial({ color: '#8f6c38', metalness: 0.9, roughness: 0.4 }) })
  // The palm's leaves are blended, so they show whatever was drawn before them. Cutting them out instead fixes that.
  palm.traverse(part => { if (part instanceof Mesh && part.material instanceof MeshStandardMaterial && part.material.transparent) Object.assign(part.material, { transparent: false, depthWrite: true, alphaTest: 0.35, side: DoubleSide }) })
  const group = new Group().add(
    scatter(lamp, lamps),
    scatter(paradise, [{ at: [-24.6, 0, 9.9], turn: [0, 40, 0], scale: 1.25 }, { at: [-8.6, 0, 9.9], turn: [0, 160, 0], scale: 1.3 }, { at: [-19.2, 0, 2.3], turn: [0, 250, 0], scale: 1.15 }, { at: [8.3, 0, 2.2], turn: [0, 90, 0], scale: 1.2 }, { at: [25.2, 0, 9.6], turn: [0, 90, 0], scale: 1.3 }]),
    scatter(monstera, [{ at: [-7.7, 0, 2], turn: [0, 30, 0], scale: 1.1 }, { at: [-16.9, 0, 10.4], turn: [0, 110, 0] }, { at: [16.2, 0, 10.2], turn: [0, 200, 0], scale: 1.1 }]),
    scatter(palm, [{ at: [-22.5, 0.4, 7.6], scale: 1.25 }, { at: [18.8, 0.4, 7.4], turn: [0, 100, 0], scale: 1.35 }, { at: [3.4, 0.4, 2.2], turn: [0, 190, 0], scale: 0.9 }]),
    scatter(fern, ferns), escalator,
  )
  group.traverse(part => { part.castShadow = part.receiveShadow = true })
  return { props: group, roll }
}

const LEAVES = ['#54842c', '#659438', '#467528', '#7aa342', '#8db04e'] as const
/** Ivy has got in over the edge of the roof. It hangs from the beam, climbs down the columns, and spills over the planters. */
const planIvy = () => {
  const random = dice(61)
  const [clumps, hanging]: [Tuft[], Tuft[]] = [[], []]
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
  for (const { at: [x, z], size: [w, d] } of planters) for (let i = 0; i < 90; i++) {
    const [dx, dz] = [random.between(-w / 2, w / 2), random.pick([-1, 1]) * d / 2]
    const down = random.roll() ** 1.6
    clumps.push({ at: new Vector3(x + dx, TALL.planter + 0.05 - down * 0.5, z + dz * 1.04), out: new Vector3(0, 0.5, Math.sign(dz)).normalize(), size: random.between(0.2, 0.4), colour: green() })
  }
  return { clumps, hanging }
}

/** Where the glass in the shop fronts is, along z. */
export const WINDOWS = front - 0.08
/** The whole mall. `floor` and `mirrors` are separate parts, for `polish` and `mirrorWall`. `roll` moves the escalator. `details` are too small to matter when the light is baked. */
export const buildHall = async (): Promise<{ hall: Group; floor: [Mesh, ...Mesh[]]; mirrors: [Mesh, ...Mesh[]]; windows: Group; props: Group; goods: Group; panes: Group; roll(seconds: number): void; details: Object3D[] }> => {
  const m = await loadMaterials()
  const quads = new Quads(18)
  const panes = new Group()
  buildShell(quads, m)
  const gone = new Set([3, 21, 22])
  const posts = new Set<string>()
  buildRail(quads, m, panes, posts, [left, RAIL.z], [right, RAIL.z], 0, i => gone.has(i))
  const { y, edge: lip, wide } = UPSTAIRS
  for (const [from, to] of [[[left, lip], [wide.from, lip]], [[wide.to, lip], [right, lip]], [[wide.from, wide.edge], [wide.to, wide.edge]], [[wide.to, wide.edge], [wide.to, lip]], [[wide.from, wide.edge], [wide.from, ESCALATOR.z - ESCALATOR.wide / 2]], [[wide.from, ESCALATOR.z + ESCALATOR.wide / 2], [wide.from, lip]]] as const) buildRail(quads, m, panes, posts, from, to, y, () => false)
  const goods = await buildShops(quads, m)
  const fronts = new Quads(1000)
  for (const { x, y } of shops) {
    const { quad } = fronts.at({ at: [x, y, WINDOWS], turn: [0, 180, 0] })
    // Downstairs the doors stand open.
    const wide = y === 0 ? SHOP.wide / 2 - SHOP.door : SHOP.wide / 2
    for (const side of [-1, 1]) {
      const [l, r] = [side * (SHOP.wide - wide) / 2 - wide / 2, side * (SHOP.wide - wide) / 2 + wide / 2]
      quad(m.window, WHITE, [l, 0, 0], [r, 0, 0], [r, SHOP.tall, 0], [l, SHOP.tall, 0])
    }
    const top = y === 0 ? UPSTAIRS.y - UPSTAIRS.thick : ceiling - UPSTAIRS.y
    // Black marble piers, polished like the windows.
    for (const side of [-1, 1]) fronts.at({ at: [x, y, front], turn: [0, 180, 0] }).box(m.piers, WHITE, [side * (SHOP.wide / 2 + bay / 2) / 2, 0, 0], [bay / 2 - SHOP.wide / 2, top, 0.5])
  }
  for (const { at: [x, z], size: [w, d] } of planters) {
    const { box } = quads.at({ at: [x, 0, z] })
    for (const side of [-1, 1]) { box(m.marble, WHITE, [0, 0, side * (d / 2 - 0.06)], [w, TALL.planter, 0.12]); box(m.marble, WHITE, [side * (w / 2 - 0.06), 0, 0], [0.12, TALL.planter, d - 0.24]) }
    box(m.soil, new Color('#7d6a58'), [0, 0, 0], [w - 0.2, TALL.planter - 0.08, d - 0.2])
  }
  for (const { at: [x, z], size: [w, d] } of benches) {
    const { box } = quads.at({ at: [x, 0, z] })
    for (const side of [-1, 1]) box(m.black, WHITE, [side * (w / 2 - 0.35), 0, 0], [0.3, TALL.bench - 0.1, d - 0.14])
    box(m.marble, WHITE, [0, TALL.bench - 0.1, 0], [w, 0.1, d])
  }
  const ivy = planIvy()
  const leaves = ([['clumps', m.ivy], ['hanging', m.strands]] as const).map(([kind, leafy], i) => {
    const mesh = new Mesh(growLeaves(ivy[kind], i), leafy)
    mesh.castShadow = mesh.receiveShadow = true
    return mesh
  })
  const [walls, floor, { props, roll }, windows] = await Promise.all([quads.build(), buildFloor(m), dress(), fronts.build()])
  const mirrors = windows.children as Mesh[]
  // Solid things are drawn first, so a pier has to be the one that draws the mirror's picture.
  mirrors.sort((a, b) => Number((a.material as Material).transparent) - Number((b.material as Material).transparent))
  const floors: Mesh[] = []
  floor.traverse(part => { if (part instanceof Mesh) floors.push(part) })
  panes.traverse(part => { part.renderOrder = 1 })
  return { hall: new Group().add(walls, floor, props, goods, buildColumns(m.concrete), panes, windows, ...leaves), floor: floors as [Mesh, ...Mesh[]], mirrors: [...mirrors] as [Mesh, ...Mesh[]], windows, props, goods, panes, roll, details: [props, goods, panes, windows, ...leaves] }
}
