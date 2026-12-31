import { BoxGeometry, BufferAttribute, Color, CylinderGeometry, ExtrudeGeometry, PlaneGeometry, Shape, SphereGeometry, type BufferGeometry, type Material } from 'three'
import type { Metres } from '../../engine/dream.ts'
import { dice, within, type Batch, type Placement } from '../../engine/kit.ts'
import { FLOORS, HOUSE, STOOP, TO_FENCE, type Cloth, type House, type Wall } from './block.ts'

export type Kit = {
  /** What gives the street its shape, drawn at any distance. */
  solid: Batch
  /** Small parts, drawn only near the player. */
  fine: Batch
  /** Plainer shapes that take the place of `fine` further off. */
  distant: Batch
  /** They take their colour from the geometry. `ashlar` is blocks with joints, `stone` has none, and `plain` has no texture. */
  materials: { ashlar: Material; stone: Material; brick: Material; plain: Material; glass: Material }
}

const WALLS: Record<Wall, { colour: string; trim: string; isBrick?: true }> = {
  chocolate: { colour: '#6e4a3a', trim: '#664436' }, russet: { colour: '#85574a', trim: '#7b4f42' }, umber: { colour: '#5e4738', trim: '#554032' },
  limestone: { colour: '#bfae92', trim: '#b8a688' }, painted: { colour: '#96948e', trim: '#aeaba3' }, brick: { colour: '#8f4f3e', trim: '#74503f', isBrick: true },
}
const CLOTHS: Record<Cloth, string> = { linen: '#d9cdb4', white: '#e6e4dd', rose: '#c08a80', sage: '#8f9b82', ochre: '#c29a52', slate: '#75818c' }
const DOORS: Record<House['doorPaint'], string> = { black: '#1b1b1d', oak: '#6d4326', oxblood: '#571f1f', green: '#1f3a2c' }
const CORNICES: Record<House['cornice'], string> = { black: '#26272a', brown: '#4a3126', green: '#33453b' }
const IRON = '#17181a'
/** What cancels out the average colour of each texture, so that a wall ends up the colour it is given. */
const BLEACH = { ashlar: new Color(2.66, 3.44, 5.71), stone: new Color(3.75, 4.22, 6.22), brick: new Color(2.79, 4.25, 5.98) }

export const coloured = (geometry: BufferGeometry, colour: string, by = new Color(1, 1, 1)): BufferGeometry => {
  const { r, g, b } = new Color(colour).multiply(by)
  const count = geometry.getAttribute('position').count
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(Array.from({ length: count }, () => [r, g, b]).flat()), 3))
  return geometry
}

/** Metres thick. */
const WALL = 0.3

type Span = readonly [from: number, to: number]
/** A box between two corners. Its UVs are its position in metres, so that bricks line up from one box to the next. */
const box = ([x0, x1]: Span, [y0, y1]: Span, [z0, z1]: Span): BufferGeometry => {
  const geometry = new BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)
  const [position, normal, uv] = [geometry.getAttribute('position'), geometry.getAttribute('normal'), geometry.getAttribute('uv')]
  for (let i = 0; i < position.count; i++) {
    const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)]
    if (Math.abs(normal.getX(i)) > 0.5) uv.setXY(i, z, y)
    else if (Math.abs(normal.getY(i)) > 0.5) uv.setXY(i, x, z)
    else uv.setXY(i, x, y)
  }
  return geometry
}

/** Cloth hanging in folds, `width` wide once gathered. */
const curtain = (width: number, height: number, folds: number, phase: number): BufferGeometry => {
  const cloth = new PlaneGeometry(width, height, folds * 5, 1)
  const position = cloth.getAttribute('position')
  for (let i = 0; i < position.count; i++) {
    const along = (position.getX(i) / width + 0.5) * folds * Math.PI * 2 + phase
    position.setZ(i, (Math.sin(along) + 0.3 * Math.sin(along * 2.3)) * 0.03)
  }
  cloth.computeVertexNormals()
  return cloth
}

type Opening = { middle: number; width: number; bottom: number; top: number }
type Hood = House['hood'] | 'none'

/** Builds on one flat stretch of wall, measured from its middle at pavement height. Positive z is out towards the street. */
const wallBuilder = ({ solid, fine, distant, materials }: Kit, face: Placement, wall: Wall) => {
  const { colour, trim, isBrick } = WALLS[wall]
  const add = (batch: Batch, material: Material, geometry: BufferGeometry, placement: Placement = { at: [0, 0, 0] }) => batch.add(material, geometry, within(face, placement))
  const stone = (x: Span, y: Span, z: Span, batch = solid) => add(batch, materials.stone, coloured(box(x, y, z), trim, BLEACH.stone))
  const plain = (tint: string, x: Span, y: Span, z: Span, batch = fine) => add(batch, materials.plain, coloured(box(x, y, z), tint))
  const DEEP: Span = [-WALL, 0]

  const masonry = (x: Span, y: Span, isStone = false) => {
    if (x[1] - x[0] < 0.001 || y[1] - y[0] < 0.001) return
    const kind = isBrick && !isStone ? 'brick' : 'ashlar'
    add(solid, materials[kind], coloured(box(x, y, DEEP), isStone ? trim : colour, BLEACH[kind]))
  }
  return {
    add, stone, plain,
    /** One storey of wall, with openings given from left to right. */
    storey([left, right]: Span, y: Span, openings: readonly Opening[], isStone = false) {
      let from = left
      for (const { middle, width, bottom, top } of openings) {
        const [start, end] = [middle - width / 2, middle + width / 2]
        masonry([from, start], y, isStone)
        masonry([start, end], [y[0], bottom], isStone)
        masonry([start, end], [top, y[1]], isStone)
        from = end
      }
      masonry([from, right], y, isStone)
    },
    /** A sash window with its curtains drawn. */
    window({ middle, width, bottom, top }: Opening, cloth: Cloth, hood: Hood, seed: number) {
      const random = dice(seed)
      const [left, right, height] = [middle - width / 2, middle + width / 2, top - bottom]
      const half = width / 2 + 0.05
      for (const side of [-1, 1]) add(fine, materials.plain, coloured(curtain(half, height + 0.04, Math.round(half * 9), random.between(0, 6)), CLOTHS[cloth]), {
        at: [middle + side * (half / 2 - 0.015), (bottom + top) / 2, -0.245 + side * 0.004],
      })
      add(distant, materials.plain, coloured(new PlaneGeometry(width, height), CLOTHS[cloth]), { at: [middle, (bottom + top) / 2, -0.245] })
      add(solid, materials.glass, new PlaneGeometry(width, height), { at: [middle, (bottom + top) / 2, -0.17] })
      const sash = wall === 'limestone' || wall === 'painted' ? '#22252a' : random.chance(0.8) ? '#2b2622' : '#cfc8b8'
      const meet = bottom + height * 0.5
      for (const x of [left, right - 0.06]) plain(sash, [x, x + 0.06], [bottom, top], [-0.2, -0.12])
      for (const [y, tall] of [[bottom, 0.09], [meet - 0.025, 0.05], [top - 0.07, 0.07]] as const) plain(sash, [left, right], [y, y + tall], [-0.2, -0.13])
      stone([left - 0.12, right + 0.12], [bottom - 0.12, bottom], [-0.1, 0.12])
      if (hood === 'none') { stone([left - 0.1, right + 0.1], [top, top + 0.2], [-0.1, 0.05], fine); return }
      for (const [x0, x1] of [[left - 0.15, left], [right, right + 0.15]] as const) stone([x0, x1], [bottom, top + 0.06], [-0.1, 0.06], fine)
      stone([left - 0.15, right + 0.15], [top, top + 0.2], [-0.1, 0.08])
      stone([left - 0.24, right + 0.24], [top + 0.2, top + 0.29], [-0.1, 0.22])
      for (const x of [left - 0.13, right + 0.01]) stone([x, x + 0.12], [top - 0.1, top + 0.2], [0, 0.17], fine)
      if (hood === 'pointed') {
        const gable = new Shape().moveTo(-width / 2 - 0.2, 0).lineTo(width / 2 + 0.2, 0).lineTo(0, 0.26).closePath()
        add(solid, materials.stone, coloured(new ExtrudeGeometry(gable, { depth: 0.24, bevelEnabled: false }), trim, BLEACH.stone), { at: [middle, top + 0.29, -0.08] })
      }
    },
    courses(x: Span, heights: readonly number[], out = 0.05) { for (const y of heights) stone(x, [y, y + 0.14], [-0.1, out]) },
  }
}
type WallBuilder = ReturnType<typeof wallBuilder>

const DOORWAY = { width: 1.4, height: 2.85, transom: 0.5 }

/** Double doors under a hood on brackets, with a curtain behind the glass above them. */
const buildDoor = ({ stone, plain, add }: WallBuilder, { materials, solid }: Kit, house: House, x: number) => {
  const { width, height, transom } = DOORWAY
  const [floor, top] = [FLOORS.parlour, FLOORS.parlour + height]
  const [left, right] = [x - width / 2, x + width / 2]
  const paint = DOORS[house.doorPaint]
  const doorTop = top - transom
  plain(paint, [left, right], [floor, doorTop], [-0.29, -0.24], solid)
  for (const side of [-1, 1]) {
    const middle = x + side * width / 4
    for (const [low, high] of [[0.14, 0.72], [0.84, 1.25], [1.37, 2.22]] as const) {
      plain(paint, [middle - 0.25, middle + 0.25], [floor + low, floor + high], [-0.25, -0.215])
      plain(paint, [middle - 0.17, middle + 0.17], [floor + low + 0.08, floor + high - 0.08], [-0.22, -0.195])
    }
    plain('#a8843c', [x + side * 0.07 - 0.02, x + side * 0.07 + 0.02], [floor + 1, floor + 1.14], [-0.24, -0.16])
  }
  plain(paint, [x - 0.02, x + 0.02], [floor, doorTop], [-0.24, -0.2])
  plain(paint, [left, right], [doorTop, doorTop + 0.09], [-0.29, -0.16])
  add(solid, materials.plain, coloured(curtain(width, transom, 10, 1), CLOTHS[house.cloths[0]]), { at: [x, top - transom / 2 + 0.04, -0.25] })
  add(solid, materials.glass, new PlaneGeometry(width, transom), { at: [x, top - transom / 2, -0.19] })
  for (const [x0, x1] of [[left - 0.34, left], [right, right + 0.34]] as const) {
    stone([x0, x1], [floor, top + 0.1], [-0.1, 0.14])
    stone([x0 - 0.04, x1 + 0.04], [floor, floor + 0.24], [-0.1, 0.2])
    stone([x0 + 0.05, x1 - 0.05], [top - 0.3, top + 0.12], [0.1, 0.42])
  }
  stone([left - 0.36, right + 0.36], [top, top + 0.34], [-0.1, 0.2])
  stone([left - 0.5, right + 0.5], [top + 0.34, top + 0.48], [-0.1, 0.56])
  if (house.hood === 'pointed') {
    const gable = new Shape().moveTo(-width / 2 - 0.46, 0).lineTo(width / 2 + 0.46, 0).lineTo(0, 0.42).closePath()
    add(solid, materials.stone, coloured(new ExtrudeGeometry(gable, { depth: 0.6, bevelEnabled: false }), WALLS[house.wall].trim, BLEACH.stone), { at: [x, top + 0.48, -0.08] })
  }
}

const iron = (radius: number, length: number, sides = 6) => coloured(new CylinderGeometry(radius, radius, length, sides, 1, true), IRON)

const buildStoop = ({ stone, add }: WallBuilder, { materials, fine, solid }: Kit, house: House, x: number) => {
  const { steps, run, width, wall } = STOOP
  const [rise, tread, top] = [FLOORS.parlour / steps, run / steps, FLOORS.parlour]
  const { trim } = WALLS[house.wall]
  for (let step = 0; step < steps; step++) {
    const height = top - step * rise
    stone([x - width / 2, x + width / 2], [height - 0.05, height], [step * tread, (step + 1) * tread + 0.03])
    stone([x - width / 2, x + width / 2], [0, height - 0.05], [step * tread, (step + 1) * tread])
  }
  const cheek = new Shape().moveTo(0, 0).lineTo(run + 0.05, 0).lineTo(run + 0.05, 0.3).lineTo(tread * 0.6, top + 0.12).lineTo(0, top + 0.12).closePath()
  for (const side of [-1, 1]) {
    const at = x + side * (width / 2 + wall / 2)
    add(solid, materials.stone, coloured(new ExtrudeGeometry(cheek, { depth: wall, bevelEnabled: false }), trim, BLEACH.stone), { at: [at + wall / 2, 0, 0], turn: [0, -90, 0] })
    const slope = Math.atan2(top - 0.18, run - tread * 0.55)
    const length = Math.hypot(top - 0.18, run - tread * 0.55)
    const middle = (up: number): Metres => [at, (top + 0.42) / 2 + up, (run + tread * 0.6) / 2]
    const lean = 90 - slope * 180 / Math.PI
    for (const up of [0.12, 0.86]) add(fine, materials.plain, iron(up > 0.5 ? 0.028 : 0.018, length), { at: middle(up), turn: [180 - lean, 0, 0] })
    for (let i = 1; i < 14; i++) {
      const along = i / 14
      const [z, y] = [tread * 0.6 + (run - tread * 0.55) * along, top + 0.12 - (top - 0.18) * along]
      add(fine, materials.plain, iron(0.011, 0.84, 4), { at: [at, y + 0.42, z] })
    }
    add(fine, materials.plain, iron(0.055, 1.35, 8), { at: [at, 0.67, run + 0.05] })
    add(fine, materials.plain, coloured(new SphereGeometry(0.085, 10, 8), IRON), { at: [at, 1.42, run + 0.05] })
    add(fine, materials.plain, iron(0.035, 0.95), { at: [at, top + 0.55, 0.06] })
  }
}

export const buildFence = ({ fine, solid, materials }: Kit, row: Placement, stretch: { from: number; to: number }) => {
  const { from, to } = stretch
  const [length, middle] = [to - from, (from + to) / 2]
  const bar = (batch: Batch, geometry: BufferGeometry, at: Metres) => batch.add(materials.plain, geometry, within(row, { at }))
  for (const [y, tall] of [[0.12, 0.04], [0.92, 0.04]] as const) bar(solid, coloured(box([-length / 2, length / 2], [0, tall], [-0.02, 0.02]), IRON), [middle, y, TO_FENCE - 0.04])
  const pickets = Math.round(length / 0.13)
  for (let i = 0; i <= pickets; i++) {
    const x = from + length * i / pickets
    bar(fine, iron(0.009, 1.02, 4), [x, 0.51, TO_FENCE - 0.04])
    bar(fine, coloured(new CylinderGeometry(0, 0.022, 0.1, 4, 1, true), IRON), [x, 1.05, TO_FENCE - 0.04])
  }
}

type Storey = { low: number; high: number; bottom: number; top: number }
const storeys = (house: House): Storey[] => {
  const { parlour, second, third, fourth } = FLOORS
  return [
    { low: 0, high: parlour - 0.14, bottom: 0.3, top: 1.32 },
    { low: parlour - 0.14, high: second, bottom: parlour + 0.55, top: parlour + 2.95 },
    { low: second, high: third, bottom: second + 0.55, top: second + 2.5 },
    { low: third, high: fourth, bottom: third + 0.55, top: third + 2.35 },
    ...house.isTall ? [{ low: fourth, high: FLOORS.top.tall, bottom: fourth + 0.5, top: fourth + 2 }] : [],
  ]
}
export const roofOf = ({ isTall }: House) => isTall ? FLOORS.top.tall : FLOORS.top.low

const BAY = { base: 3.3, front: 1.7, out: 0.8 }

/** `row` is where the pavement meets the middle of the house front. */
export const buildHouse = (kit: Kit, row: Placement, house: House, isAtCorner: boolean) => {
  const front = wallBuilder(kit, row, house.wall)
  const edge = HOUSE.width / 2
  const roof = roofOf(house)
  const door = house.door * 1.95
  const levels = storeys(house)
  const cloth = (seed: number, level: number) => {
    const [usual, other] = house.cloths
    return dice(house.seed + level * 31 + seed).chance(0.8) ? usual : other
  }
  const isGarden = (level: number) => level === 0
  const seed = (level: number, n: number) => house.seed + level * 100 + n
  const hoodFor = (level: number): Hood => level === 0 ? 'none' : level === 1 ? house.hood : level < 4 ? 'flat' : 'none'

  const bay = { from: -house.door * 1.2 - BAY.base / 2, to: -house.door * 1.2 + BAY.base / 2 }
  levels.forEach(({ low, high, bottom, top }, level) => {
    const columns = house.hasBay ? [door] : [-1.95, 0, 1.95]
    const openings = columns.map((middle): Opening => {
      if (middle === door && level === 1) return { middle, width: DOORWAY.width, bottom: FLOORS.parlour, top: FLOORS.parlour + DOORWAY.height }
      return { middle, width: middle === door && level === 0 ? 0.7 : 1.08, bottom, top }
    })
    // The bay covers the wall behind it.
    front.storey([-edge, edge], [low, high], openings, isGarden(level))
    openings.forEach((opening, n) => {
      if (opening.middle === door && level === 1) buildDoor(front, kit, house, door)
      // The stairs cover this one.
      else if (opening.middle === door && level === 0) return
      else front.window(opening, cloth(n, level), hoodFor(level), seed(level, n))
    })
  })
  const belts = [FLOORS.parlour - 0.14, FLOORS.second - 0.1, ...house.isTall ? [FLOORS.fourth - 0.1] : []]
  front.courses([-edge, edge], belts)

  if (house.hasBay) {
    const middle = (bay.from + bay.to) / 2
    const lean = (BAY.base - BAY.front) / 2
    const slant = Math.hypot(lean, BAY.out)
    const angle = Math.atan2(BAY.out, lean) * 180 / Math.PI
    const faces = [
      { at: [middle - BAY.front / 2 - lean / 2, 0, BAY.out / 2] as Metres, turn: -angle, width: slant, pane: 0.66, tuck: [WALL, 0] },
      { at: [middle, 0, BAY.out] as Metres, turn: 0, width: BAY.front, pane: 1.08, tuck: [0, 0] },
      { at: [middle + BAY.front / 2 + lean / 2, 0, BAY.out / 2] as Metres, turn: angle, width: slant, pane: 0.66, tuck: [0, WALL] },
    ] as const
    faces.forEach(({ at, turn, width, pane, tuck }, n) => {
      const face = wallBuilder(kit, within(row, { at, turn: [0, turn, 0] }), house.wall)
      levels.forEach(({ low, high, bottom, top }, level) => {
        const opening = { middle: 0, width: pane, bottom, top }
        // The slanted sides run on into the wall behind.
        face.storey([-width / 2 - tuck[0], width / 2 + tuck[1]], [low, high], [opening], isGarden(level))
        face.window(opening, cloth(n + 5, level), 'none', seed(level, n + 5))
      })
      face.courses([-width / 2 - 0.03, width / 2 + 0.03], belts)
      face.stone([-width / 2 - 0.05, width / 2 + 0.05], [roof - 0.3, roof], [-0.2, 0.1])
    })
    const cap = new Shape().moveTo(bay.from, 0).lineTo(middle - BAY.front / 2, BAY.out).lineTo(middle + BAY.front / 2, BAY.out).lineTo(bay.to, 0).closePath()
    front.add(kit.solid, kit.materials.plain, coloured(new ExtrudeGeometry(cap, { depth: 0.05, bevelEnabled: false }), '#3a3a3c'), { at: [0, roof, 0], turn: [90, 0, 0] })
  }

  buildStoop(front, kit, house, door)

  const cornice = CORNICES[house.cornice]
  const out = house.hasBay ? 0.35 : 0.62
  front.plain(cornice, [-edge, edge], [roof, roof + 0.62], [-0.3, 0.1], kit.solid)
  front.plain(cornice, [-edge, edge], [roof + 0.62, roof + 0.78], [-0.3, out], kit.solid)
  front.plain(cornice, [-edge, edge], [roof + 0.78, roof + 0.9], [-0.3, out + 0.14], kit.solid)
  front.plain(cornice, [-edge, edge], [roof + 0.04, roof + 0.12], [0, 0.17], kit.solid)
  for (let x = -edge + 0.25; x < edge; x += 0.55) front.plain(cornice, [x - 0.07, x + 0.07], [roof + 0.16, roof + 0.64], [0, out - 0.06])
  front.add(kit.solid, kit.materials.brick, coloured(box([isAtCorner ? -edge + 0.3 : -edge, edge], [0, roof + 0.6], [-HOUSE.depth, -0.3]), '#8d5a48', BLEACH.brick))
  front.plain('#94604d', [edge * 0.5, edge * 0.5 + 0.9], [roof + 0.6, roof + 2.2], [-6, -4.6], kit.solid)
}

/** The bare brick wall at the end of a row, facing the side street. */
export const buildEndWall = (kit: Kit, face: Placement, house: House) => {
  const end = wallBuilder(kit, face, 'brick')
  const edge = HOUSE.depth / 2
  storeys(house).forEach(({ low, high, bottom, top }, level) => {
    const openings = [-3.4, 0.4, 3.2].map((middle): Opening => ({ middle, width: 0.95, bottom, top: Math.min(top, bottom + 2) }))
    end.storey([-edge, edge], [low, high], openings)
    openings.forEach((opening, n) => end.window(opening, house.cloths[n % 2]!, 'none', house.seed + level * 100 + 50 + n))
  })
  end.courses([-edge, edge], [FLOORS.parlour - 0.14, FLOORS.second - 0.1])
  end.stone([-edge, edge], [roofOf(house), roofOf(house) + 0.6], [-0.3, 0.05])
}
