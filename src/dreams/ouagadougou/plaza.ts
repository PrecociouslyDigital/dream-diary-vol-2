import { Color, Group, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, Vector3, type Material } from 'three'
import { model } from '../../engine/assets.ts'
import { dice, scatter, type Placement } from '../../engine/kit.ts'
import type { Tuft } from '../../engine/leaves.ts'
import { Quads } from '../../engine/quads.ts'
import { BENCH, benches, HIGH, HOLE, LOW, PERGOLA, pillars, RAIL, rails, STEPS, tables, TERRACE, type Run } from './plaza-plan.ts'
import { STAIRS, surfacesAt, VAULT } from './stairwell.ts'

type Materials = { brick: Material; ashlar: Material; stone: Material; concrete: Material; plain: Material; pane: Material; leafy: Material; flower: Material }

const buildRail = (quads: Quads, stone: Material, { from, to, y }: Run, posts: Set<string>) => {
  const long = Math.hypot(to[0] - from[0], to[1] - from[1])
  const { box, quad } = quads.at({ at: [from[0], y, from[1]], turn: [0, from[1] === to[1] ? 0 : -90, 0] })
  const pale = new Color('#d3c4b4')
  const spans = Math.max(1, Math.round(long / 4))
  for (let i = 0; i <= spans; i++) {
    const x = i / spans * long
    // Rails that meet share the post at the corner.
    const post = [from[0] + (to[0] - from[0]) * i / spans, y, from[1] + (to[1] - from[1]) * i / spans].map(n => n.toFixed(1)).join()
    if (posts.has(post)) continue
    posts.add(post)
    box(stone, pale, [x, 0, 0], [0.56, RAIL.tall + 0.06, 0.56])
    box(stone, pale, [x, RAIL.tall + 0.06, 0], [0.64, 0.1, 0.64])
  }
  box(stone, pale, [long / 2, 0, 0], [long, 0.16, 0.36])
  box(stone, pale, [long / 2, 0.78, 0], [long, 0.1, 0.4])
  // Seen from the stairs below.
  quad(stone, pale, [0, 0.78, -0.2], [long, 0.78, -0.2], [long, 0.78, 0.2], [0, 0.78, 0.2])
  box(stone, pale, [long / 2, 0.88, 0], [long, 0.07, 0.35])
  box(stone, pale, [long / 2, 0.95, 0], [long, 0.04, 0.24])
  for (let x = 0.5; x < long - 0.3; x += 0.44) box(stone, pale, [x, 0.16, 0], [0.19, 0.62, 0.2])
}

const LEAVES = ['#5d8a2e', '#6f9c38', '#4c7a2a', '#86ab45', '#98b552'] as const
const BLOOMS = ['#d81f62', '#e43a78', '#c2185b', '#f06292'] as const

/** A thick roof of leaves over the pergola, hanging down at its edges, with sprays of flowers. */
const planVines = (): { leaves: Tuft[]; flowers: Tuft[] } => {
  const random = dice(28)
  const [leaves, flowers]: [Tuft[], Tuft[]] = [[], []]
  const top = HIGH + PERGOLA.up + 0.25
  const { left, right, front, back } = PERGOLA
  const leaf = (at: Vector3, out: Vector3, size: number) => leaves.push({ at, out, size, colour: new Color(random.pick(LEAVES)).multiplyScalar(random.between(0.75, 1.1)) })
  for (let i = 0; i < 2300; i++) {
    const [x, z] = [random.between(left - 0.7, right + 0.7), random.between(front - 0.7, back + 0.7)]
    const mound = 0.45 + 0.35 * Math.sin(x * 1.1) * Math.cos(z * 0.9)
    leaf(new Vector3(x, top + random.between(0, mound), z), new Vector3(random.between(-0.4, 0.4), 1, random.between(-0.4, 0.4)).normalize(), random.between(0.45, 0.85))
  }
  const edges = [[left, front, right, front, 0, -1], [right, front, right, back, 1, 0], [left, back, right, back, 0, 1]] as const
  for (const [ax, az, bx, bz, outX, outZ] of edges) for (let t = 0; t < 1; t += 0.16 / Math.hypot(bx - ax, bz - az)) {
    const long = 0.5 + 1.25 * Math.max(0, Math.sin(t * 17 + ax) * 0.5 + 0.35 + random.between(-0.3, 0.4))
    const blooms = random.chance(0.16)
    for (let down = 0; down < long; down += 0.15) {
      const at = new Vector3(ax + (bx - ax) * t + outX * random.between(0.1, 0.6) + random.between(-0.1, 0.1), top + 0.2 - down, az + (bz - az) * t + outZ * random.between(0.1, 0.6) + random.between(-0.1, 0.1))
      const out = new Vector3(outX, 0.3, outZ).normalize()
      if (blooms && down > long * 0.45) flowers.push({ at, out, size: random.between(0.16, 0.3), colour: new Color(random.pick(BLOOMS)) })
      else leaf(at, out, random.between(0.25, 0.55) * (1 - 0.4 * down / long))
    }
  }
  return { leaves, flowers }
}

/** The café closes off the back of the terrace. It is tan stone blocks with pointed windows. */
const buildCafe = (quads: Quads, { ashlar, stone, pane }: Materials) => {
  const { left, right, back } = TERRACE
  const { box, quad } = quads.at({ at: [0, HIGH, back], turn: [0, 180, 0] })
  const [tan, dark] = [new Color('#d8c6ab'), new Color('#20242a')]
  box(ashlar, tan, [-(left + right) / 2, 0, -3], [right - left, 5.6, 6])
  box(stone, tan, [-(left + right) / 2, 5.6, -3], [right - left + 0.8, 0.5, 6.8])
  quad(stone, tan, [-right - 0.4, 5.6, 0], [-left + 0.4, 5.6, 0], [-left + 0.4, 5.6, 0.4], [-right - 0.4, 5.6, 0.4])
  for (let x = -right + 3; x < -left - 1; x += 5.6) {
    for (const by of [-0.75, 0.75]) {
      const [l, r, m] = [x + by - 0.6, x + by + 0.6, x + by]
      quad(pane, dark, [l, 1, 0.04], [r, 1, 0.04], [r, 3.6, 0.04], [l, 3.6, 0.04])
      quad(pane, dark, [l, 3.6, 0.04], [r, 3.6, 0.04], [m, 4.8, 0.04], [m, 4.8, 0.04])
      box(stone, tan, [m, 1, 0.06], [0.07, 3.7, 0.08])
      for (const bar of [1.85, 2.7, 3.55]) box(stone, tan, [m, bar, 0.06], [1.2, 0.07, 0.07])
    }
    box(stone, tan, [x, 0.8, 0.1], [3.1, 0.2, 0.4])
    // Buttresses step back as they go up.
    box(ashlar, tan, [x + 2.8, 0, 0.45], [1, 3, 1])
    box(ashlar, tan, [x + 2.8, 3, 0.25], [0.9, 2, 0.6])
    box(stone, tan, [x + 2.8, 3, 0.45], [1.1, 0.14, 1.1])
  }
}

/** The terrace, its furniture and the café. The vines come back as `leaves` and `flowers`, for the caller to grow. */
export const buildPlaza = async (materials: Materials): Promise<{ whole: Group; leaves: Tuft[]; flowers: Tuft[] }> => {
  const { brick, ashlar, stone, concrete } = materials
  const quads = new Quads(1000)
  const { quad, box } = quads.at({ at: [0, 0, 0] })
  const [red, pale] = [new Color('#d8a791'), new Color('#cfc1ae')]
  const { left, right, front, edge, back } = TERRACE
  const floor = (x0: number, x1: number, z0: number, z1: number, y: number) => quad(brick, red, [x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0])
  floor(left, right, front, edge, LOW)
  floor(left, HOLE.left, edge, back, HIGH)
  floor(HOLE.right, right, edge, back, HIGH)
  floor(HOLE.left, HOLE.right, edge, HOLE.front, HIGH)
  floor(HOLE.left, HOLE.right, HOLE.back, back, HIGH)
  // The stairs come out of a round vault, so the floor comes down to meet it at both sides.
  const middle = (HOLE.left + HOLE.right) / 2
  for (const [i, [across, up]] of VAULT.slice(0, -1).entries()) {
    const [next, nextUp] = VAULT[i + 1]!
    const opens = (up: number) => HOLE.front + STAIRS.run - surfacesAt(up)
    const [a, b, c, d] = [[middle + across, HIGH, HOLE.back], [middle + next, HIGH, HOLE.back], [middle + next, HIGH, opens(nextUp)], [middle + across, HIGH, opens(up)]] as const
    // At the top of the vault, one end is a point, and a piece can't start there.
    if (across < 0) quad(brick, red, a, b, c, d)
    else quad(brick, red, b, c, d, a)
  }
  for (const [from, to] of benches) {
    box(ashlar, pale, [(from + to) / 2, LOW, edge + BENCH.deep / 2], [to - from, HIGH - LOW + BENCH.tall - 0.08, BENCH.deep])
    box(stone, pale, [(from + to) / 2, HIGH + BENCH.tall - 0.08, edge + BENCH.deep / 2], [to - from, 0.08, BENCH.deep + 0.1])
  }
  const rise = (HIGH - LOW) / STEPS.count
  // Each step is a wider block under the last, so that they spread out to both sides.
  for (let i = 0; i < STEPS.count; i++) {
    const [out, behind] = [(i + 1) * STEPS.deep, 0.02 * (i + 1)]
    box(brick, red, [(STEPS.from + STEPS.to) / 2, LOW, edge + (behind - out) / 2], [STEPS.to - STEPS.from + out * 2, HIGH - LOW - i * rise - 0.001, out + behind])
  }
  // The retaining wall drops to the roofs below.
  const wall = (x0: number, x1: number, z0: number, z1: number) => box(ashlar, pale, [(x0 + x1) / 2, LOW - 24, (z0 + z1) / 2], [x1 - x0, 23.9, z1 - z0])
  // It leaves room behind it for the stairs from the mall.
  const room = HOLE.front - 0.8
  wall(left - 0.4, right + 0.4, front - 0.4, room)
  wall(left - 0.4, HOLE.left - 4, room, back + 0.4)
  wall(HOLE.right + 1, right + 0.4, room, back + 0.4)
  const posts = new Set<string>()
  for (const rail of rails) buildRail(quads, stone, rail, posts)

  for (const [x, z, y] of pillars) box(concrete, pale, [x, y, z], [0.38, HIGH + PERGOLA.up - y, 0.38])
  const beam = HIGH + PERGOLA.up
  for (const x of [PERGOLA.left, (PERGOLA.left + PERGOLA.right) / 2, PERGOLA.right]) box(concrete, pale, [x, beam - 0.5, (PERGOLA.front + PERGOLA.back) / 2], [0.35, 0.5, PERGOLA.back - PERGOLA.front + 1])
  for (let z = PERGOLA.front; z <= PERGOLA.back; z += 1.5) box(concrete, pale, [(PERGOLA.left + PERGOLA.right) / 2, beam, z], [PERGOLA.right - PERGOLA.left + 1.2, 0.3, 0.2])
  buildCafe(quads, materials)

  const [table, chair, cup, glass, bottle, parasol, vinePot, plant, cypress] = await Promise.all([model('cafeTable'), model('cafeChair'), model('cup'), model('wineGlass'), model('wineBottle'), model('parasol'), model('vinePot'), model('pottedPlant'), model('pottedCypress')])
  // Glass that bends light makes three.js draw the whole valley a second time.
  bottle.traverse(part => { if (part instanceof Mesh && part.material instanceof MeshPhysicalMaterial) part.material = new MeshStandardMaterial({ color: '#16231a', roughness: 0.12, metalness: 0.3 }) })
  const chairs = tables.flatMap(({ at: [x, y, z], chairs }): Placement[] => chairs.map(([angle, out]) => {
    const radians = angle * Math.PI / 180
    return { at: [x + Math.sin(radians) * out, y, z + Math.cos(radians) * out], turn: [0, angle + 180 + (out - 0.75) * 120, 0] }
  }))
  const on = (table: number, x: number, z: number): Placement => { const [tx, ty, tz] = tables[table]!.at; return { at: [tx + x, ty + 0.742, tz + z], turn: [0, x * 900, 0] } }
  const whole = await quads.build()
  whole.add(
    scatter(table, tables.map(({ at }) => ({ at }))), scatter(chair, chairs),
    scatter(cup, [on(0, 0.12, 0.05), on(0, -0.14, -0.08), on(1, -0.15, 0.1), on(2, 0.1, 0.1), on(3, 0, 0.1), on(6, 0.1, 0)]), scatter(glass, [on(1, 0.16, 0.04), on(1, 0.05, -0.17), on(4, 0.1, 0), on(7, 0.1, 0.1)]), scatter(bottle, [on(1, 0.02, 0.02), on(7, -0.1, 0)]),
    scatter(parasol, [{ at: [-10.5, LOW, -0.6] }, { at: [11.5, HIGH, 6.6] }, { at: [8.5, HIGH, 9.6] }]),
    scatter(vinePot, [{ at: [7, HIGH, 1.7] }, { at: [-3.2, HIGH, 1.8], turn: [0, 80, 0] }, { at: [16.2, LOW, -4.9], scale: 1.2 }, { at: [-5.2, LOW, -4.7], turn: [0, 140, 0] }]),
    scatter(plant, [{ at: [11.6, HIGH, 1.7] }, { at: [2.3, LOW, 0], turn: [0, 60, 0] }, { at: [-3.4, LOW, -0.3] }, { at: [16.3, LOW, -3.4] }]),
    scatter(cypress, [{ at: [16.2, LOW, -0.6] }, { at: [-14, HIGH, 11.6] }, { at: [15.8, HIGH, 11.6] }]),
  )
  return { whole, ...planVines() }
}
