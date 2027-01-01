import { BoxGeometry, BufferAttribute, Color, CylinderGeometry, ExtrudeGeometry, PlaneGeometry, Shape, SphereGeometry, TorusGeometry, type BufferGeometry, type Material } from 'three'
import type { Metres } from '../../engine/dream.ts'
import { dice, within, type Batch, type Placement } from '../../engine/kit.ts'
import { rest } from '../../engine/pace.ts'
import { band, cornice, dentils, frame, LIP, panel, pilaster, rosette, sill } from './trim.ts'
import { curtain, shadowOn } from './curtains.ts'
import { DOORWAY, FLOORS, HOUSE, STOOP, TO_FENCE, type Cloth, type House, type Wall } from './block.ts'

export type Kit = {
  /** What gives the street its shape, drawn at any distance. */
  solid: Batch
  /** Small parts, drawn only near the player. */
  fine: Batch
  /** Plainer shapes that take the place of `fine` further off. */
  distant: Batch
  /** Where plants grow out of the window boxes. */
  planters: Placement[]
  /** They take their colour from the geometry. `ashlar` is blocks with joints, `stone` has none, `iron` is mottled, `plain` has no texture, and `shadow` is what shows through a curtain. */
  materials: { ashlar: Material; stone: Material; brick: Material; plain: Material; iron: Material; wood: Material; cloth: Material; shadow: Material; glass: Material }
}

const WALLS: Record<Wall, { colour: string; trim: string; isBrick?: true }> = {
  chocolate: { colour: '#6e4a3a', trim: '#664436' }, russet: { colour: '#85574a', trim: '#7b4f42' }, umber: { colour: '#5e4738', trim: '#554032' },
  limestone: { colour: '#bfae92', trim: '#b8a688' }, pink: { colour: '#b98c80', trim: '#a9796d' }, ochre: { colour: '#bd8450', trim: '#a87245' }, cream: { colour: '#cdbfa4', trim: '#b9a98c' }, brick: { colour: '#8f4f3e', trim: '#74503f', isBrick: true },
}
const CLOTHS: Record<Cloth, string> = { linen: '#d9cdb4', white: '#e6e4dd', rose: '#c08a80', sage: '#8f9b82', ochre: '#c29a52', slate: '#75818c' }
const DOORS: Record<House['doorPaint'], string> = { black: '#17181a', mahogany: '#5c301c', walnut: '#4a3120', green: '#1c3527' }
const CORNICES: Record<House['cornice'], string> = { black: '#26272a', brown: '#4a3126', green: '#33453b' }
const IRON = '#3a3b3f'
/** What cancels out the average colour of each texture, so that a wall ends up the colour it is given. */
const BLEACH = { ashlar: new Color(2.66, 3.44, 5.71), stone: new Color(3.75, 4.22, 6.22), brick: new Color(2.79, 4.25, 5.98), wood: new Color(2.78, 4.72, 10.20), cloth: new Color(3.8, 5.3, 10) }
const cloth = (kind: Cloth) => new Color(CLOTHS[kind]).multiply(BLEACH.cloth).multiplyScalar(0.62)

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

/** `rise` is how much of the height, below `top`, is an arch. */
type Opening = { middle: number; width: number; bottom: number; top: number; rise?: number }
/** `none` has no cornice over it, and `lintel` is one plain stone. */
type Hood = House['hood'] | 'none' | 'lintel'

const ARC = 14
/** Points along an arch from left to right, measured from the middle of its foot. */
const arch = (half: number, rise: number, steps = ARC) => Array.from({ length: steps + 1 }, (_, i) => {
  const angle = Math.PI * (1 - i / steps)
  return { x: Math.cos(angle) * half, y: Math.sin(angle) * rise }
})
/** A band that follows an arch, cut into wedges. */
const wedges = (half: number, rise: number, thick: number, depth: number, count: number, gap: number): BufferGeometry[] => Array.from({ length: count }, (_, i) => {
  const [from, to] = [Math.PI * (1 - i / count) - gap, Math.PI * (1 - (i + 1) / count) + gap]
  const steps = 3
  const at = (n: number, out: number) => { const angle = from + (to - from) * n / steps; return { x: Math.cos(angle) * (half + out), y: Math.sin(angle) * (rise + out) } }
  const shape = new Shape()
  for (let n = 0; n <= steps; n++) { const p = at(n, 0); if (n === 0) shape.moveTo(p.x, p.y); else shape.lineTo(p.x, p.y) }
  for (let n = steps; n >= 0; n--) { const p = at(n, thick); shape.lineTo(p.x, p.y) }
  return new ExtrudeGeometry(shape.closePath(), { depth, bevelEnabled: false })
})

/** Builds on one flat stretch of wall, measured from its middle at pavement height. Positive z is out towards the street. */
const wallBuilder = ({ solid, fine, distant, materials }: Kit, face: Placement, wall: Wall) => {
  const { colour, trim, isBrick } = WALLS[wall]
  const add = (batch: Batch, material: Material, geometry: BufferGeometry, placement: Placement = { at: [0, 0, 0] }) => batch.add(material, geometry, within(face, placement))
  const stone = (x: Span, y: Span, z: Span, batch = solid) => add(batch, materials.stone, coloured(box(x, y, z), trim, BLEACH.stone))
  const carved = (geometry: BufferGeometry, at: Metres = [0, 0, 0], batch = fine) => add(batch, materials.stone, coloured(geometry, trim, BLEACH.stone), { at })
  const plain = (tint: string, x: Span, y: Span, z: Span, batch = fine) => add(batch, materials.plain, coloured(box(x, y, z), tint))
  const DEEP: Span = [-WALL, 0]

  const masonry = (x: Span, y: Span, isStone = false) => {
    if (x[1] - x[0] < 0.001 || y[1] - y[0] < 0.001) return
    const kind = isBrick && !isStone ? 'brick' : 'ashlar'
    add(solid, materials[kind], coloured(box(x, y, DEEP), isStone ? trim : colour, BLEACH[kind]))
  }
  return {
    add, stone, plain, carved,
    place: (placement: Placement) => within(face, placement),
    wood: (tint: string, x: Span, y: Span, z: Span, batch = fine) => add(batch, materials.wood, coloured(box(x, y, z), tint, BLEACH.wood)),
    /** One storey of wall, with openings given from left to right. */
    storey([left, right]: Span, y: Span, openings: readonly Opening[], isStone = false) {
      let from = left
      for (const { middle, width, bottom, top, rise = 0 } of openings) {
        const [start, end] = [middle - width / 2, middle + width / 2]
        masonry([from, start], y, isStone)
        masonry([start, end], [y[0], bottom], isStone)
        masonry([start, end], [top, y[1]], isStone)
        if (rise > 0) {
          const over = new Shape().moveTo(start, top)
          for (const { x, y } of arch(width / 2, rise)) over.lineTo(middle + x, top - rise + y)
          const kind = isBrick && !isStone ? 'brick' : 'ashlar'
          add(solid, materials[kind], coloured(new ExtrudeGeometry(over.lineTo(end, top).closePath(), { depth: WALL, bevelEnabled: false }), isStone ? trim : colour, BLEACH[kind]), { at: [0, 0, -WALL] })
        }
        from = end
      }
      masonry([from, right], y, isStone)
    },
    /** A sash window with its curtains drawn. */
    window({ middle, width, bottom, top, rise = 0 }: Opening, drapes: Cloth, hood: Hood, seed: number, carving: House['trim'] = 'moulded') {
      const random = dice(seed)
      const [left, right, height] = [middle - width / 2, middle + width / 2, top - bottom]
      const half = width / 2 + 0.05
      const thing = random.chance(0.36) ? { at: random.between(-0.25, 0.25) * width, kind: random.pick([0, 0, 1, 2, 3]) } : undefined
      for (const side of [-1, 1]) {
        const hanging = curtain({ width: half, height: height + 0.04, folds: Math.round(half * 11), phase: random.between(0, 6) }, cloth(drapes))
        const across = side * (half / 2 - 0.015)
        const place = { at: [middle + across, (bottom + top) / 2, -0.245 + side * 0.004] as Metres }
        add(fine, materials.cloth, hanging, place)
        if (thing) add(fine, materials.shadow, shadowOn(hanging, thing.kind, thing.at - across), place)
      }
      // About as light as the folds are on average.
      add(distant, materials.plain, coloured(new PlaneGeometry(width, height), CLOTHS[drapes], new Color(0.4, 0.39, 0.38)), { at: [middle, (bottom + top) / 2, -0.245] })
      add(solid, materials.glass, new PlaneGeometry(width, height), { at: [middle, (bottom + top) / 2, -0.17] })
      const sash = wall === 'limestone' || wall === 'cream' || wall === 'pink' ? '#22252a' : random.chance(0.8) ? '#2b2622' : '#cfc8b8'
      const meet = bottom + height * 0.5
      for (const x of [left, right - 0.06]) plain(sash, [x, x + 0.06], [bottom, top], [-0.2, -0.12])
      for (const [y, tall] of [[bottom, 0.09], [meet - 0.025, 0.05], [top - 0.07, 0.07]] as const) plain(sash, [left, right], [y, y + tall], [-0.2, -0.13])
      stone([left, right], [bottom - 0.085, bottom + LIP], [-0.2, 0])
      stone([left - 0.12, right + 0.12], [bottom - 0.08, bottom], [-0.1, 0.07], distant)
      carved(sill(left - 0.13, right + 0.13), [0, bottom, 0])
      const LINTEL = 0.2
      if (hood === 'lintel') { stone([left - 0.1, right + 0.1], [top - LIP, top + LINTEL], [-0.1, 0.05]); return }
      if (rise > 0) {
        for (const wedge of wedges(width / 2 - 0.06, rise - 0.06, 0.06, 0.076, 6, 0)) add(fine, materials.plain, coloured(wedge, sash), { at: [middle, top - rise, -0.2] })
        for (const wedge of wedges(width / 2, rise, 0.11, 0.05, 6, 0)) add(distant, materials.stone, coloured(wedge, trim, BLEACH.stone), { at: [middle, top - rise, 0] })
        carved(frame([[left, bottom], ...arch(width / 2, rise).map(({ x, y }) => [middle + x, top - rise + y] as const), [right, bottom]]))
        stone([middle - 0.055, middle + 0.055], [top - 0.015, top + 0.17], [0, 0.1], fine)
        return
      }
      const isFluted = carving === 'fluted' && hood !== 'none'
      const SIDE = isFluted ? 0.17 : 0.112
      for (const [x0, x1] of [[left - SIDE, left], [right, right + SIDE]] as const) stone([x0, x1], [bottom, top], [-0.1, 0.05], distant)
      stone([left - SIDE, right + SIDE], [top, top + SIDE], [-0.1, 0.05], distant)
      if (!isFluted) carved(frame([[left, bottom], [left, top], [right, top], [right, bottom]]))
      if (hood === 'none') return
      const ledge = top + (isFluted ? LINTEL + 0.1 : LINTEL)
      stone([left - 0.24, right + 0.24], [ledge, ledge + 0.12], [-0.1, 0.12], distant)
      carved(cornice(left - SIDE - 0.02, right + SIDE + 0.02), [0, ledge, 0])
      if (isFluted) {
        for (const side of [-1, 1] as const) {
          const edge = side === -1 ? left : right
          const across: Span = side === -1 ? [left - SIDE, left] : [right, right + SIDE]
          carved(pilaster(edge, side, bottom, top, SIDE, 0.05, 3))
          for (const [low, high] of [[bottom, bottom + 0.16], [top - 0.62, top - 0.45], [top - 0.02, ledge]] as const) stone([across[0] - LIP * 2, across[1] + LIP * 2], [low, high], [0, 0.066], fine)
          stone([across[0] + 0.02, across[1] - 0.02], [top + 0.04, ledge], [0, 0.1], fine)
          for (const y of [top - 0.535, top + 0.15]) carved(rosette(0.062), [(across[0] + across[1]) / 2, y, y > top ? 0.1 : 0.066])
        }
        stone([left, right], [top - LIP, ledge], [-0.1, 0.045])
        carved(dentils(left + 0.02, right - 0.02, ledge - 0.055, ledge, 0.08))
        carved(dentils(left - 0.1, right + 0.1, bottom - 0.13, bottom - 0.085, 0.04))
      }
      if (hood !== 'pointed') return
      const gable = new Shape().moveTo(-width / 2 - SIDE - 0.1, 0).lineTo(width / 2 + SIDE + 0.1, 0).lineTo(0, 0.19).closePath()
      add(solid, materials.stone, coloured(new ExtrudeGeometry(gable, { depth: 0.16, bevelEnabled: false }), trim, BLEACH.stone), { at: [middle, ledge + 0.118, -0.08] })
      carved(rosette(0.07, 8), [middle, ledge + 0.2, 0.08])
    },
    /** A shallow panel in the wall under a window. */
    panel(x: Span, y: Span, isCarved: boolean) {
      carved(panel(...x, ...y))
      if (isCarved) for (const by of [-0.3, 0, 0.3]) carved(rosette(by === 0 ? 0.1 : 0.07), [(x[0] + x[1]) / 2 + by, (y[0] + y[1]) / 2, 0])
    },
    /** Bands of stone between the storeys. The path is seen from above. */
    courses(path: readonly (readonly [number, number])[], heights: readonly number[]) { for (const y of heights) carved(band(path), [0, y, 0], solid) },
  }
}
type WallBuilder = ReturnType<typeof wallBuilder>

const riseOf = ({ hood }: House) => hood === 'arched' ? DOORWAY.width / 2 : 0

/** Double doors with a window over them, square or arched. */
const buildDoor = ({ stone, plain, wood, add, carved }: WallBuilder, { materials, solid, fine }: Kit, house: House, x: number) => {
  const { width, height } = DOORWAY
  const rise = riseOf(house)
  const over = rise > 0 ? rise : DOORWAY.transom
  const [floor, top] = [FLOORS.parlour, FLOORS.parlour + height]
  const [left, right] = [x - width / 2, x + width / 2]
  const [paint, colour] = [DOORS[house.doorPaint], cloth(house.cloths[0])]
  const lintel = top - over
  wood(paint, [left, right], [floor, lintel], [-0.29, -0.25], solid)
  for (const side of [-1, 1]) {
    const leaf = x + side * width / 4
    const half = width / 4 - 0.015
    const [low, high] = [floor + 0.98, lintel - 0.2]
    // Stiles and rails.
    for (const edge of [-1, 1]) wood(paint, [leaf + edge * (half - 0.055) - 0.055, leaf + edge * (half - 0.055) + 0.055], [floor, lintel], [-0.25, -0.2])
    for (const [y0, y1] of [[floor, floor + 0.24], [low - 0.16, low], [high, lintel]] as const) wood(paint, [leaf - half, leaf + half], [y0, y1], [-0.25, -0.202])
    plain('#77643a', [leaf - half + 0.03, leaf + half - 0.03], [floor + 0.03, floor + 0.21], [-0.2, -0.195])
    for (const [inset, out] of [[0.13, -0.236], [0.2, -0.214]] as const) wood(paint, [leaf - half + inset, leaf + half - inset], [floor + 0.24 + inset - 0.09, low - 0.16 - inset + 0.09], [-0.25, out])
    add(fine, materials.cloth, curtain({ width: half * 2 - 0.2, height: high - low, folds: 7, phase: side + house.seed % 5, deep: 0.007 }, colour), { at: [leaf, (low + high) / 2, -0.226] })
    add(fine, materials.glass, new PlaneGeometry(half * 2 - 0.2, high - low), { at: [leaf, (low + high) / 2, -0.207] })
    add(fine, materials.plain, coloured(new SphereGeometry(0.034, 10, 8), '#8f7640'), { at: [x + side * 0.075, floor + DOORWAY.knob, -0.16] })
    plain('#8f7640', [x + side * 0.075 - 0.022, x + side * 0.075 + 0.022], [floor + 0.92, floor + 1.12], [-0.2, -0.192])
  }
  wood(paint, [x - 0.018, x + 0.018], [floor, lintel], [-0.22, -0.185])
  wood(paint, [left, right], [lintel, lintel + 0.1], [-0.29, -0.13])
  add(solid, materials.cloth, curtain({ width, height: over, folds: 15, phase: 1, deep: 0.014, rows: 2 }, colour), { at: [x, top - over / 2, -0.26] })
  add(solid, materials.glass, new PlaneGeometry(width, over), { at: [x, top - over / 2, -0.19] })
  if (rise > 0) {
    for (const wedge of wedges(width / 2 - 0.09, rise - 0.09, 0.09, 0.12, 8, 0)) add(fine, materials.wood, coloured(wedge, paint, BLEACH.wood), { at: [x, lintel + 0.01, -0.24] })
    for (const wedge of wedges(width / 2, rise, 0.36, 0.09, 11, 0.012)) add(solid, materials.stone, coloured(wedge, WALLS[house.wall].trim, BLEACH.stone), { at: [x, lintel, 0] })
    stone([x - 0.13, x + 0.13], [top - 0.02, top + 0.46], [0, 0.17])
    for (const [x0, x1] of [[left - 0.34, left], [right, right + 0.34]] as const) {
      stone(x1 === left ? [x0, x1 + LIP] : [x0 - LIP, x1], [floor, lintel - 0.14], [-0.1, 0.07])
      stone([x0 - 0.05, x1 + 0.05], [lintel - 0.14, lintel], [-0.1, 0.16])
      stone([x0 - 0.04, x1 + 0.04], [floor, floor + 0.26], [-0.1, 0.13])
    }
    return
  }
  for (const [x0, x1] of [[left - 0.34, left], [right, right + 0.34]] as const) {
    const side = x1 === left ? -1 : 1
    carved(pilaster(side === -1 ? left : right, side, floor, top + 0.1, 0.34, 0.14, 4), [0, 0, 0], solid)
    carved(rosette(0.1, 8), [(x0 + x1) / 2, top - 0.42, 0.14])
    stone([x0 - 0.04, x1 + 0.04], [floor, floor + 0.24], [-0.1, 0.2])
    stone([x0 + 0.05, x1 - 0.05], [top - 0.3, top + 0.02], [0.1, 0.42])
  }
  stone([left - 0.36, right + 0.36], [top - LIP, top + 0.22], [-0.1, 0.2])
  stone([left - 0.42, right + 0.42], [top + 0.22, top + 0.33], [-0.1, 0.44])
  carved(cornice(left - 0.42, right + 0.42, 0.5), [0, top + 0.22, 0.44], solid)
  carved(dentils(left - 0.3, right + 0.3, top + 0.14, top + 0.22, 0.09), [0, 0, 0.2])
  if (house.hood === 'pointed') {
    const gable = new Shape().moveTo(-width / 2 - 0.46, 0).lineTo(width / 2 + 0.46, 0).lineTo(0, 0.4).closePath()
    add(solid, materials.stone, coloured(new ExtrudeGeometry(gable, { depth: 0.6, bevelEnabled: false }), WALLS[house.wall].trim, BLEACH.stone), { at: [x, top + 0.34, -0.08] })
  }
}

/** A round bar. Its UVs are in metres, so that the casting marks stay the same size on every bar. */
const iron = (radius: number, length: number, sides = 6) => {
  const bar = new CylinderGeometry(radius, radius, length, sides, 1, true)
  const uv = bar.getAttribute('uv')
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * Math.max(0.05, radius * Math.PI * 2), uv.getY(i) * length)
  return coloured(bar, IRON)
}
const ring = (radius: number, thick: number) => coloured(new TorusGeometry(radius, thick, 4, 12), IRON)

/** Window bars that bulge out near the bottom, to leave room for a window box. */
const GUARD = { out: 0.09, belly: 0.34, bulge: 1.15, gap: 0.115 }
/** Metres of window box for each plant. */
export const PLANT = 0.4
const buildGuard = ({ add, place }: WallBuilder, { materials, fine, planters }: Kit, { middle, width, bottom, top, rise = 0 }: Opening, hasPlants: boolean): void => {
  const [low, high, half] = [bottom - 0.02, top - rise + 0.06, width / 2 + 0.05]
  const tall = Math.min(high - low, GUARD.bulge)
  const profile = [[high, GUARD.out], [low + tall * 0.58, GUARD.out], [low + tall * 0.4, GUARD.belly * 0.82], [low + tall * 0.2, GUARD.belly], [low + tall * 0.05, GUARD.belly * 0.85], [low, GUARD.out]] as const
  const bars = Math.round(half * 2 / GUARD.gap)
  for (let i = 0; i <= bars; i++) {
    const x = middle - half + half * 2 * i / bars
    profile.slice(1).forEach(([y1, z1], n) => {
      const [y0, z0] = profile[n]!
      const [rise, reach] = [y0 - y1, z0 - z1]
      add(fine, materials.iron, iron(0.0085, Math.hypot(rise, reach) + 0.006, 4), { at: [x, (y0 + y1) / 2, (z0 + z1) / 2], turn: [Math.atan2(reach, rise) * 180 / Math.PI, 0, 0] })
    })
  }
  const rail = (y: number, z: number) => add(fine, materials.iron, coloured(box([middle - half - 0.02, middle + half + 0.02], [y - 0.012, y + 0.012], [z - 0.01, z + 0.012]), IRON))
  for (const [y, z] of [[high - 0.03, GUARD.out], [low + tall * 0.58, GUARD.out], [low + tall * 0.2, GUARD.belly], [low + 0.01, GUARD.out]] as const) rail(y, z)
  for (const x of [middle - half, middle + half]) for (const y of [low + tall * 0.2, high - 0.03]) add(fine, materials.iron, coloured(box([x - 0.01, x + 0.01], [y - 0.01, y + 0.01], [0, y === high - 0.03 ? GUARD.out : GUARD.belly]), IRON))
  if (!hasPlants) return
  const [long, base] = [half * 2 - 0.16, low + tall * 0.06]
  add(fine, materials.plain, coloured(box([middle - long / 2, middle + long / 2], [base, base + 0.15], [0.12, 0.29]), '#8a5139'))
  const count = Math.round(long / PLANT)
  for (let i = 0; i < count; i++) planters.push(place({ at: [middle + long * ((i + 0.5) / count - 0.5), base + 0.12, 0.205] }))
}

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
    for (const up of [0.12, 0.86]) add(fine, materials.iron, iron(up > 0.5 ? 0.028 : 0.018, length), { at: middle(up), turn: [180 - lean, 0, 0] })
    for (let i = 1; i < 14; i++) {
      const along = i / 14
      const [z, y] = [tread * 0.6 + (run - tread * 0.55) * along, top + 0.12 - (top - 0.18) * along]
      add(fine, materials.iron, iron(0.011, 0.84, 4), { at: [at, y + 0.42, z] })
    }
    add(fine, materials.iron, iron(0.055, 1.35, 8), { at: [at, 0.67, run + 0.05] })
    add(fine, materials.iron, coloured(new SphereGeometry(0.085, 10, 8), IRON), { at: [at, 1.42, run + 0.05] })
    add(fine, materials.iron, iron(0.035, 0.95), { at: [at, top + 0.55, 0.06] })
  }
}

/** Cast iron fencing, either plain spears or a pattern of hoops and rings. */
export const buildFence = ({ fine, solid, materials }: Kit, row: Placement, stretch: { from: number; to: number }, style: House['fence']) => {
  const { from, to } = stretch
  const [length, middle, z] = [to - from, (from + to) / 2, TO_FENCE - 0.04]
  const bar = (batch: Batch, geometry: BufferGeometry, at: Metres) => batch.add(materials.iron, geometry, within(row, { at }))
  const rail = (y: number, tall: number, thick = 0.02) => bar(solid, coloured(box([-length / 2, length / 2], [0, tall], [-thick, thick]), IRON), [middle, y, z])
  for (const x of [from + 0.03, to - 0.03]) bar(solid, coloured(box([-0.03, 0.03], [0, 1.1], [-0.03, 0.03]), IRON), [x, 0, z])
  if (style === 'spears') {
    rail(0.12, 0.04)
    rail(0.92, 0.04)
    const pickets = Math.round(length / 0.13)
    for (let i = 0; i <= pickets; i++) {
      const x = from + length * i / pickets
      bar(fine, iron(0.009, 1.02, 4), [x, 0.51, z])
      bar(fine, coloured(new CylinderGeometry(0, 0.022, 0.1, 4, 1, true), IRON), [x, 1.05, z])
    }
    return
  }
  rail(0.06, 0.05, 0.028)
  rail(0.2, 0.025)
  rail(0.78, 0.025)
  rail(0.95, 0.045, 0.032)
  const bays = Math.max(1, Math.round(length / 0.21))
  const wide = length / bays
  for (let i = 0; i < bays; i++) {
    const x = from + wide * (i + 0.5)
    for (const side of [-0.25, 0.25]) bar(fine, iron(0.01, 0.42, 5), [x + side * wide, 0.42, z])
    bar(fine, coloured(new TorusGeometry(wide * 0.25, 0.01, 4, 8, Math.PI), IRON), [x, 0.63, z])
    bar(fine, ring(wide * 0.2, 0.009), [x, 0.4, z])
    bar(fine, coloured(new SphereGeometry(0.018, 6, 5), IRON), [x, 0.4, z])
    bar(fine, ring(0.062, 0.01), [x, 0.875, z])
    bar(fine, ring(0.05, 0.009), [x, 0.14, z])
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
export const buildHouse = async (kit: Kit, row: Placement, house: House, isAtCorner: boolean) => {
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
  /** People can reach the garden and parlour windows from the street. */
  const hasGuards = (level: number) => level < 2
  const seed = (level: number, n: number) => house.seed + level * 100 + n
  const hoodFor = (level: number): Hood => level === 0 ? 'none' : level === 1 ? house.hood : level < 4 ? 'flat' : 'none'

  const bay = { from: -house.door * 1.2 - BAY.base / 2, to: -house.door * 1.2 + BAY.base / 2 }
  for (const [level, { low, high, bottom, top }] of levels.entries()) {
    await rest()
    // The bay covers the other columns.
    const columns = house.hasBay ? [door] : [-1.95, 0, 1.95]
    const openings = columns.map((middle): Opening => {
      if (middle === door && level === 1) return { middle, width: DOORWAY.width, bottom: FLOORS.parlour, top: FLOORS.parlour + DOORWAY.height, rise: riseOf(house) }
      return { middle, width: middle === door && level === 0 ? 0.7 : 1.08, bottom, top, rise: house.hood !== 'arched' || level === 0 ? 0 : level === 1 ? 0.54 : 0.16 }
    })
    front.storey([-edge, edge], [low, high], openings, isGarden(level))
    openings.forEach((opening, n) => {
      if (opening.middle === door && level === 1) buildDoor(front, kit, house, door)
      // The stairs cover the window under the door.
      else if (opening.middle === door && level === 0) return
      else {
        front.window(opening, cloth(n, level), hoodFor(level), seed(level, n), house.trim)
        if (level === 1) front.panel([opening.middle - 0.5, opening.middle + 0.5], [FLOORS.parlour + 0.1, bottom - 0.17], house.trim === 'fluted')
        if (hasGuards(level)) buildGuard(front, kit, opening, (n + level) % 2 === 0)
      }
    })
  }
  const belts = [FLOORS.parlour - 0.14, FLOORS.second - 0.1, ...house.isTall ? [FLOORS.fourth - 0.1] : []]
  front.courses([[-edge, 0], [edge, 0]], belts)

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
    for (const [n, { at, turn, width, pane, tuck }] of faces.entries()) {
      await rest()
      const face = wallBuilder(kit, within(row, { at, turn: [0, turn, 0] }), house.wall)
      levels.forEach(({ low, high, bottom, top }, level) => {
        const opening = { middle: 0, width: pane, bottom, top }
        // The slanted sides run on into the wall behind.
        face.storey([-width / 2 - tuck[0], width / 2 + tuck[1]], [low, high], [opening], isGarden(level))
        face.window(opening, cloth(n + 5, level), 'none', seed(level, n + 5))
        if (hasGuards(level)) buildGuard(face, kit, opening, n === 1)
      })
      face.stone([-width / 2 - 0.05, width / 2 + 0.05], [roof - 0.3, roof], [-0.2, 0.1])
    }
    // Corner stones, which also hide where the faces meet.
    for (const x of [middle - BAY.front / 2, middle + BAY.front / 2]) front.stone([x - 0.07, x + 0.07], [0, roof], [BAY.out - 0.16, BAY.out + 0.03])
    front.courses([[bay.from, 0], [middle - BAY.front / 2, BAY.out], [middle + BAY.front / 2, BAY.out], [bay.to, 0]], belts.map(y => y + LIP))
    const cap = new Shape().moveTo(bay.from, 0).lineTo(middle - BAY.front / 2, BAY.out).lineTo(middle + BAY.front / 2, BAY.out).lineTo(bay.to, 0).closePath()
    front.add(kit.solid, kit.materials.plain, coloured(new ExtrudeGeometry(cap, { depth: 0.05, bevelEnabled: false }), '#3a3a3c'), { at: [0, roof, 0], turn: [90, 0, 0] })
  }

  buildStoop(front, kit, house, door)

  const cornice = CORNICES[house.cornice]
  const out = house.hasBay ? 0.35 : 0.62
  front.plain(cornice, [-edge, edge], [roof, roof + 0.62], [-0.3, 0.1], kit.solid)
  front.plain(cornice, [-edge, edge], [roof + 0.62, roof + 0.78], [-0.3, out], kit.solid)
  front.plain(cornice, [-edge, edge], [roof + 0.78, roof + 0.9], [-0.3, out + 0.14], kit.solid)
  front.plain(cornice, [-edge + LIP, edge - LIP], [roof + 0.04, roof + 0.12], [0, 0.17], kit.solid)
  for (let x = -edge + 0.25; x < edge; x += 0.55) front.plain(cornice, [x - 0.07, x + 0.07], [roof + 0.16, roof + 0.64], [0, out - 0.06])
  front.add(kit.solid, kit.materials.brick, coloured(box([isAtCorner ? -edge + 0.3 : -edge, edge], [0, roof + 0.6], [-HOUSE.depth, -0.3]), '#8d5a48', BLEACH.brick))
  front.plain('#94604d', [edge * 0.5, edge * 0.5 + 0.9], [roof + 0.6, roof + 2.2], [-6, -4.6], kit.solid)
}

/** The bare brick wall at the end of a row, facing the side street. */
export const buildEndWall = (kit: Kit, face: Placement, house: House) => {
  const end = wallBuilder(kit, face, 'brick')
  const edge = HOUSE.depth / 2
  // The front wall turns the corner, and covers this much of the end.
  const front = edge - WALL
  storeys(house).forEach(({ low, high, bottom, top }, level) => {
    const openings = [-3.4, 0.4, 3.2].map((middle): Opening => ({ middle, width: 0.95, bottom, top: Math.min(top, bottom + 2) }))
    end.storey([-edge, front], [low, high], openings)
    openings.forEach((opening, n) => {
      end.window(opening, house.cloths[n % 2]!, 'lintel', house.seed + level * 100 + 50 + n)
      if (level === 0) buildGuard(end, kit, opening, n === 1)
    })
  })
  end.courses([[-edge, 0], [front, 0]], [FLOORS.parlour - 0.14, FLOORS.second - 0.1])
  end.stone([-edge, front], [roofOf(house), roofOf(house) + 0.6], [-0.3, 0.05])
}
